# Phone two-factor authentication test

Status: prepared, not executed. A physical phone and the owner account are required.

1. Connect the Pixel and open SyNexus on that phone, or use the phone that receives the SMS code.
2. Sign in with the owner account.
3. Open Security settings and confirm a phone number can be verified.
4. Request a verification code and enter the code received on the phone.
5. Confirm the session reaches the verified phone state and that protected pages require that verification.
6. Sign out, sign in again, and confirm the phone verification challenge is required again when the session is not already verified.
7. Enter one incorrect code and confirm access is refused.
8. Do not disable MFA as part of this test.

This test is not marked passed until those steps are completed on the phone.
