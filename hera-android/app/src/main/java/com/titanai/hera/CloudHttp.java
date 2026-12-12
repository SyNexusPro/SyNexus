package com.titanai.hera;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Cloud HTTPS for the standalone companion.
 * Binds to validated Wi-Fi/cellular and recovers from flaky dual-stack DNS
 * via network-scoped lookup and DoH against 1.1.1.1 (no hostname DNS required).
 */
public final class CloudHttp {
    private static final String TAG = "HeraCloudHttp";
    private static volatile Network boundNetwork;
    private static volatile ConnectivityManager connectivityManager;
    private static final ConcurrentHashMap<String, String> ipv4Cache = new ConcurrentHashMap<>();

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
            connectivityManager = cm;
            Network chosen = pickNetwork(cm);
            if (chosen != null) {
                cm.bindProcessToNetwork(chosen);
                boundNetwork = chosen;
                Log.i(TAG, "bound process to validated network");
            }
        } catch (Exception error) {
            Log.w(TAG, "bindToBestNetwork: " + error.getMessage());
        }
    }

    private static Network pickNetwork(ConnectivityManager cm) {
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
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                    chosen = network;
                    break;
                }
                if (chosen == null) chosen = network;
            }
        }
        return chosen;
    }

    public static HttpURLConnection open(String absoluteUrl) throws IOException {
        if (connectivityManager != null) {
            Network refreshed = pickNetwork(connectivityManager);
            if (refreshed != null) {
                try {
                    connectivityManager.bindProcessToNetwork(refreshed);
                } catch (Exception ignored) {
                }
                boundNetwork = refreshed;
            }
        }
        IOException last = null;
        List<String> candidates = expandUrls(absoluteUrl);
        for (String candidate : candidates) {
            try {
                return openOne(candidate);
            } catch (IOException error) {
                last = error;
                Log.w(TAG, "open failed for " + candidate + ": " + error.getMessage());
            }
        }
        if (last != null) throw last;
        throw new UnknownHostException("Unable to reach SyNexus cloud");
    }

    private static List<String> expandUrls(String absoluteUrl) throws IOException {
        List<String> out = new ArrayList<>();
        out.add(absoluteUrl);
        URL url = new URL(absoluteUrl);
        if ("www.synexus.pro".equalsIgnoreCase(url.getHost())) {
            out.add(absoluteUrl.replace("www.synexus.pro", "synexus.pro"));
        }
        return out;
    }

    private static HttpURLConnection openOne(String absoluteUrl) throws IOException {
        URL url = new URL(absoluteUrl);
        Network network = boundNetwork;
        if (network != null) {
            try {
                return (HttpURLConnection) network.openConnection(url);
            } catch (UnknownHostException error) {
                return openViaIpv4(url, network, error);
            }
        }
        try {
            return (HttpURLConnection) url.openConnection();
        } catch (UnknownHostException error) {
            if (boundNetwork != null) return openViaIpv4(url, boundNetwork, error);
            throw error;
        }
    }

    private static HttpURLConnection openViaIpv4(URL url, Network network, UnknownHostException original)
        throws IOException {
        String ip = resolveIpv4(url.getHost(), network);
        if (ip == null || ip.isEmpty()) throw original;
        URL ipv4Url = rewriteHost(url, ip);
        javax.net.ssl.HttpsURLConnection https =
            (javax.net.ssl.HttpsURLConnection) network.openConnection(ipv4Url);
        https.setRequestProperty("Host", url.getHost());
        https.setSSLSocketFactory(new SniSslSocketFactory(url.getHost()));
        https.setHostnameVerifier((hostname, session) ->
            url.getHost().equalsIgnoreCase(hostname)
                || url.getHost().equalsIgnoreCase(session.getPeerHost())
                || javax.net.ssl.HttpsURLConnection.getDefaultHostnameVerifier().verify(url.getHost(), session)
        );
        return https;
    }

    private static String resolveIpv4(String host, Network network) {
        String cached = ipv4Cache.get(host);
        if (cached != null) return cached;
        try {
            InetAddress[] all;
            if (Build.VERSION.SDK_INT >= 34) {
                all = network.getAllByName(host);
            } else {
                all = InetAddress.getAllByName(host);
            }
            for (InetAddress address : all) {
                if (address instanceof Inet4Address) {
                    String ip = address.getHostAddress();
                    if (ip != null) {
                        ipv4Cache.put(host, ip);
                        return ip;
                    }
                }
            }
        } catch (Exception error) {
            Log.w(TAG, "network getAllByName failed: " + error.getMessage());
        }
        String viaDoh = resolveIpv4ViaDoh(host, network);
        if (viaDoh != null) ipv4Cache.put(host, viaDoh);
        return viaDoh;
    }

    /** Resolve A records using Cloudflare DoH at a literal IP so DNS itself cannot fail first. */
    private static String resolveIpv4ViaDoh(String host, Network network) {
        HttpURLConnection connection = null;
        try {
            URL doh = new URL(
                "https://1.1.1.1/dns-query?name=" + host + "&type=A"
            );
            connection = (HttpURLConnection) network.openConnection(doh);
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setRequestProperty("Accept", "application/dns-json");
            connection.setRequestProperty("Host", "cloudflare-dns.com");
            if (connection instanceof javax.net.ssl.HttpsURLConnection) {
                javax.net.ssl.HttpsURLConnection https = (javax.net.ssl.HttpsURLConnection) connection;
                https.setSSLSocketFactory(new SniSslSocketFactory("cloudflare-dns.com"));
                https.setHostnameVerifier((hostname, session) ->
                    "cloudflare-dns.com".equalsIgnoreCase(hostname)
                        || javax.net.ssl.HttpsURLConnection.getDefaultHostnameVerifier()
                            .verify("cloudflare-dns.com", session)
                );
            }
            int code = connection.getResponseCode();
            if (code != 200) return null;
            InputStream stream = connection.getInputStream();
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[2048];
            int n;
            while ((n = stream.read(chunk)) >= 0) buffer.write(chunk, 0, n);
            stream.close();
            JSONObject json = new JSONObject(buffer.toString(StandardCharsets.UTF_8.name()));
            JSONArray answers = json.optJSONArray("Answer");
            if (answers == null) return null;
            for (int i = 0; i < answers.length(); i += 1) {
                JSONObject ans = answers.optJSONObject(i);
                if (ans == null) continue;
                if (ans.optInt("type", 0) != 1) continue;
                String data = ans.optString("data", "");
                if (data.matches("\\d+\\.\\d+\\.\\d+\\.\\d+")) return data;
            }
            return null;
        } catch (Exception error) {
            Log.w(TAG, "DoH resolve failed: " + error.getMessage());
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static URL rewriteHost(URL url, String host) throws IOException {
        int port = url.getPort();
        String file = url.getFile() == null ? "" : url.getFile();
        if (port > 0) return new URL(url.getProtocol(), host, port, file);
        return new URL(url.getProtocol(), host, file);
    }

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
