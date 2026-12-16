# Env backups encrypted

Plaintext `.env-backups` contents were archived and AES-256-CBC encrypted on 2026-12-16.

- Cipher archive (outside repo): `~/.synexus-secure/env-backups-20261216.tar.gz.enc`
- Key file (outside repo, mode 600): `~/.synexus-env-backups.key`

Decrypt (owner machine only):

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 310000 \
  -pass file:$HOME/.synexus-env-backups.key \
  -in $HOME/.synexus-secure/env-backups-20261216.tar.gz.enc \
  | tar -xzf - -C /path/to/restore
```

Do not commit the key or decrypted files. Rotate every credential that ever lived in these backups.
