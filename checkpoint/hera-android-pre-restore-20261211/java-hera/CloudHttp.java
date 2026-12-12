package com.titanai.hera;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.util.Log;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.URL;
import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.List;

/**
 * Cloud HTTPS helpers for the standalone companion.
 * Binds to the validated Wi-Fi/cellular network so DNS/API calls
 * do not fail with UnknownHost while the shell can still resolve names.
 */
public final class CloudHttp {
    private static final String TAG = "HeraCloudHttp";
    private static volatile Network boundNetwork;

    static {
        try {
            System.setProperty("java.net.preferIPv4Stack", "true");
        } catch (Exception ignored) {
        }
    }

    private CloudHttp() {}

    public static void bindToBestNetwork(Context context) {
        try {
            ConnectivityManager cm =
                (ConnectivityManager) context.getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return;
            Network chosen = null;
            Network active = cm.getActiveNetwork();
            if (active != null) {
                NetworkCapabilities caps = cm.getNetworkCapabilities(active);
                if (caps != null
                    && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) {
                    chosen = active;
                }
            }
            if (chosen == null) {
                for (Network network : cm.getAllNetworks()) {
                    NetworkCapabilities caps = cm.getNetworkCapabilities(network);
                    if (caps == null) continue;
                    if (!caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) continue;
                    if (!caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) continue;
                    // Prefer Wi-Fi when both are up.
                    if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                        chosen = network;
                        break;
                    }
                    if (chosen == null) chosen = network;
                }
            }
            if (chosen != null) {
                cm.bindProcessToNetwork(chosen);
                boundNetwork = chosen;
                Log.i(TAG, "bound process to validated network");
            }
        } catch (Exception error) {
            Log.w(TAG, "bindToBestNetwork: " + error.getMessage());
        }
    }

    public static HttpURLConnection open(String absoluteUrl) throws IOException {
        URL url = new URL(absoluteUrl);
        Network network = boundNetwork;
        if (network != null) {
            try {
                return (HttpURLConnection) network.openConnection(url);
            } catch (UnknownHostException error) {
                Log.w(TAG, "network DNS miss for " + url.getHost() + "; retrying with IPv4 preference");
                URL ipv4Url = preferIpv4Url(url, network);
                if (ipv4Url != null && !ipv4Url.getHost().equals(url.getHost())) {
                    // Last resort: open by IPv4 literal. TLS still needs the original hostname.
                    javax.net.ssl.HttpsURLConnection https =
                        (javax.net.ssl.HttpsURLConnection) network.openConnection(ipv4Url);
                    https.setRequestProperty("Host", url.getHost());
                    https.setSSLSocketFactory(new SniSslSocketFactory(url.getHost()));
                    https.setHostnameVerifier((hostname, session) ->
                        url.getHost().equalsIgnoreCase(hostname)
                            || url.getHost().equalsIgnoreCase(session.getPeerHost())
                            || javax.net.ssl.HttpsURLConnection.getDefaultHostnameVerifier()
                                .verify(url.getHost(), session)
                    );
                    return https;
                }
                throw error;
            }
        }
        return (HttpURLConnection) url.openConnection();
    }

    private static URL preferIpv4Url(URL url, Network network) {
        try {
            InetAddress[] all;
            if (Build.VERSION.SDK_INT >= 34) {
                all = network.getAllByName(url.getHost());
            } else {
                all = InetAddress.getAllByName(url.getHost());
            }
            List<String> v4 = new ArrayList<>();
            for (InetAddress address : all) {
                if (address instanceof Inet4Address) v4.add(address.getHostAddress());
            }
            if (v4.isEmpty()) return null;
            String host = v4.get(0);
            int port = url.getPort();
            String file = url.getFile() == null ? "" : url.getFile();
            if (port > 0) return new URL(url.getProtocol(), host, port, file);
            return new URL(url.getProtocol(), host, file);
        } catch (Exception error) {
            Log.w(TAG, "preferIpv4Url: " + error.getMessage());
            return null;
        }
    }

    /** Minimal SSLSocketFactory that sets SNI to the real hostname when connecting via IP. */
    private static final class SniSslSocketFactory extends javax.net.ssl.SSLSocketFactory {
        private final String hostname;
        private final javax.net.ssl.SSLSocketFactory delegate;

        SniSslSocketFactory(String hostname) throws IOException {
            this.hostname = hostname;
            try {
                javax.net.ssl.SSLContext context = javax.net.ssl.SSLContext.getInstance("TLS");
                context.init(null, null, null);
                this.delegate = context.getSocketFactory();
            } catch (Exception error) {
                throw new IOException("SNI SSL init failed", error);
            }
        }

        private java.net.Socket enableSni(java.net.Socket socket) {
            if (socket instanceof javax.net.ssl.SSLSocket) {
                javax.net.ssl.SSLParameters params = ((javax.net.ssl.SSLSocket) socket).getSSLParameters();
                params.setServerNames(java.util.Collections.singletonList(new javax.net.ssl.SNIHostName(hostname)));
                ((javax.net.ssl.SSLSocket) socket).setSSLParameters(params);
            }
            return socket;
        }

        @Override public String[] getDefaultCipherSuites() { return delegate.getDefaultCipherSuites(); }
        @Override public String[] getSupportedCipherSuites() { return delegate.getSupportedCipherSuites(); }
        @Override public java.net.Socket createSocket(java.net.Socket s, String host, int port, boolean autoClose) throws IOException {
            return enableSni(delegate.createSocket(s, hostname, port, autoClose));
        }
        @Override public java.net.Socket createSocket(String host, int port) throws IOException {
            return enableSni(delegate.createSocket(host, port));
        }
        @Override public java.net.Socket createSocket(String host, int port, InetAddress localHost, int localPort) throws IOException {
            return enableSni(delegate.createSocket(host, port, localHost, localPort));
        }
        @Override public java.net.Socket createSocket(InetAddress host, int port) throws IOException {
            return enableSni(delegate.createSocket(host, port));
        }
        @Override public java.net.Socket createSocket(InetAddress address, int port, InetAddress localAddress, int localPort) throws IOException {
            return enableSni(delegate.createSocket(address, port, localAddress, localPort));
        }
    }
}
