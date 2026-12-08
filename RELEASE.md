# Releasing

Nothing in this repository has been published and no accounts have been created. These are the
steps, in order, and they are all yours to do.

## Once, before the first release

**1. The npm account.**

- Sign up at <https://www.npmjs.com/signup>, verify the email address.
- Turn on two-factor authentication: *Account* → *Two-Factor Authentication* → authenticator app.
  npm requires it for publishing, and provenance will not be accepted without a verified account.
- Check the name is free: `npm view openloops-evals`. "404 Not Found" means it is yours to take.
  If it is taken, change `name` in `package.json` before anything else.

**2. The GitHub repository.**

- Create `ibrahimyaacob92/openloops-evals`, **public** (provenance is only shown for a public
  repository and a public package).
- `git remote add origin git@github.com:ibrahimyaacob92/openloops-evals.git`
- `git push -u origin main`
- The `ci` workflow runs on that push. Wait for it to be green: `npm test` and the example run
  with no MongoDB and no provider key, which is the thing most likely to be broken by a change.

**3. The npm token for the first release only.**

npm's trusted publishing is configured on a package's settings page, and there is no page until
the package exists. So the first release authenticates with a token, and after it you throw the
token away.

- npm → avatar → *Access Tokens* → *Generate New Token* → **Granular Access Token**.
  - Expiration: 7 days. It is used once.
  - Packages and scopes: *All packages* with **Read and write** (the package does not exist yet,
    so it cannot be named).
  - Organizations: none.
- GitHub → the repository → *Settings* → *Secrets and variables* → *Actions* → *New repository
  secret* → name `NPM_TOKEN`, value the token.

**4. The `npm` environment in GitHub.**

`.github/workflows/publish.yml` says `environment: npm`, which is where the secret is read from
and where you can require your own approval before a publish.

- GitHub → the repository → *Settings* → *Environments* → *New environment* → name it `npm`.
- Optional and worth it: tick *Required reviewers* and add yourself, so a tag push waits for you.
- Move the `NPM_TOKEN` secret into this environment, or leave it as a repository secret. Either is
  read by the job.

## Each release

```bash
npm test                   # typecheck and the suite, with no MongoDB and no key
npm pack --dry-run         # what would go in the tarball: dist, examples, README, LICENSE
npm version patch          # or minor; it writes package.json and makes the v0.1.1 tag
git push --follow-tags
```

The tag push starts `publish.yml`: it installs, runs `npm test`, builds through `prepublishOnly`
and publishes with `--provenance --access public`.

## After the first release

- Open <https://www.npmjs.com/package/openloops-evals> and check the **Provenance** block in the
  sidebar: it names the repository, the workflow file and the commit. If it is missing, the publish
  did not come from Actions, or `id-token: write` was lost from the workflow.
- Install it somewhere clean and check the package is usable:

    ```bash
    mkdir /tmp/try && cd /tmp/try && npm init -y && npm pkg set type=module
    npm install openloops-evals openloops nanosaas
    node -e "import('openloops-evals').then(m => console.log(Object.keys(m).join(' ')))"
    ```

- **Switch to trusted publishing and delete the token.**
  - npm → the package → *Settings* → *Trusted Publisher* → GitHub Actions, with
    organization/user `ibrahimyaacob92`, repository `openloops-evals`, workflow
    `publish.yml`, environment `npm`.
  - Delete the `env:` block (both lines) from the last step of `.github/workflows/publish.yml`,
    commit, push.
  - Delete the `NPM_TOKEN` secret in GitHub and revoke the token in npm.
  - The next release proves it: the publish step authenticates with nothing but the workflow's own
    identity.

## Replying to Jose

- npm: <https://www.npmjs.com/package/openloops-evals>
- GitHub: <https://github.com/ibrahimyaacob92/openloops-evals>

## If the publish fails

| What it says | What it means |
| --- | --- |
| `403 Forbidden ... You do not have permission to publish` | The token is missing, expired, or read-only. |
| `402 Payment Required` | `--access public` was dropped on a scoped name. It is in the workflow; check it is still there. |
| `ENEEDAUTH` | The job ran with no `NODE_AUTH_TOKEN` and no trusted publisher is configured yet. |
| `Provenance generation ... failed` | `permissions: id-token: write` is missing, or the repository is private. |
| `npm test` failed in the job but passes locally | Something in the tests reaches MongoDB, a key or the network. That is a bug in the tests, not in CI. |
| `version already exists` | `npm version` was not run, or the tag was pushed twice. Bump and tag again. |
