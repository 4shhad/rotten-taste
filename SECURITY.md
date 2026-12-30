# Security

Only the current beta is under review. Use GitHub’s **Report a vulnerability** option if enabled. Otherwise ask the maintainer for a private channel without disclosing details publicly. Include the affected version, impact and steps using synthetic entries. Never attach a real journal, recovery code, session link or environment file.

Only the Supabase URL and publishable key belong in the browser. Access depends on authenticated row ownership. Keep service-role credentials, provider keys, OAuth secrets and CLI state outside Git. Review built JavaScript before deployment. Local SQLite is for loopback only.

If a secret leaks, restrict access, notify the owner privately, coordinate revocation and replacement, then assess logs, forks and history. Deleting a file alone does not revoke a key.
