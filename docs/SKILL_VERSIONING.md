# Skill versioning and release controls

Develop a new definition in a reviewed Git branch by updating the registry, its procedure, any required schema and its tests. Bump the skill's semantic version when the procedure or contract changes. Run the release and behavior checks before an administrator approves the release. Execution receipts retain the actual version used. Owner feedback stays in its workspace and cannot write to the registry.

The application runs the version bundled with its Git revision. A privileged operator can generate a version-scoped publish or retire statement for review. Use a new output path for each generated statement.

```sh
npm run skills:release
npm run skills:release -- retire --skill fact-checking --output /tmp/maya-retire-fact-checking.sql
```

Apply that reviewed statement using the dedicated database administrator account to retire only the named version. The `publish` command prepares the opposite policy decision for the version in the current checkout. Rollback uses a reviewed deployment of the prior Git revision and re-publishes its version if that version was retired. The runtime database user has read-only access to release state. Browser-based super-admin publishing, side-by-side version pinning and automatic feedback proposals remain future work.
