# Put this project on GitHub

## What to upload

The `controller-kit` folder is the repository root. Upload **its contents**, including hidden `.github/`, `.gitignore`, `.gitattributes` and `.editorconfig`. `README.md`, `package.json`, `sdk/` and `LICENSE` should sit directly at the repository root, not inside another `controller-kit/` folder.

Do not upload the outer Codex workspace, downloaded NETUM Android SDK, device reports, local caches, package tarballs or the ZIP itself as source files. The upload bundle already excludes those items. Extract the ZIP before uploading.

Recommended repository name: `arcade-controller-kit`. Description: “Browser controller SDK for barcode scanners, foot pedals and QR games, with setup tools and a playable example.”

## Simplest route: GitHub Desktop

1. Extract the repository ZIP and keep the `controller-kit` folder.
2. In GitHub Desktop, add that folder as a local repository. If prompted that it is not a repository, create a repository there using the existing files. Preserve the included README, license and ignore rules.
3. Review the changes and make the initial commit.
4. Publish the repository to your account; choose public if you want the code available as open source.
5. Open the repository on GitHub and check that the README renders and the Tests workflow passes.

If using GitHub's web upload instead, create an empty repository without generated README/license files and upload the extracted contents. Hidden files can be missed by drag-and-drop, so check that `.github/workflows/test.yml` is present afterward.

## Terminal alternative

Run from inside the extracted `controller-kit` directory:

```sh
git init -b main
git add .
git commit -m "Initial release of Arcade Controller Kit 0.10.0"
```

Create an empty GitHub repository, then use the exact remote URL GitHub supplies:

```sh
git remote add origin https://github.com/YOUR-ACCOUNT/arcade-controller-kit.git
git push -u origin main
```

The account placeholder must be replaced. No repository has been created or pushed by preparing this bundle.

## Included GitHub configuration

- `.github/workflows/test.yml`: tests on Node.js 22 and 24 for pushes, pull requests and manual runs; checks package creation too. No deployment or publication occurs.
- `.github/ISSUE_TEMPLATE/`: bug and feature forms, including hardware/firmware context and redaction reminders.
- `.github/pull_request_template.md`: concise changes and verification checklist.
- `.gitignore`: excludes generated packages, local reports, caches and system files.
- `.gitattributes` and `.editorconfig`: consistent text files and line endings.
- `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md`: Apache-2.0 original project and retained MIT QR-renderer terms.

The workflow follows the official [checkout](https://github.com/actions/checkout) and [setup-node](https://github.com/actions/setup-node) actions. It uses hosted runners with read-only repository permission. There is no dependency-install step because the runtime and test suite have no npm dependencies.

## Start building games

Run the examples locally, then follow [GETTING_STARTED.md](GETTING_STARTED.md). To install a versioned snapshot into another project:

```sh
# In this library repository:
npm test
npm pack

# In your game repository, using the actual archive location:
npm install /path/to/arcade-controller-kit-0.10.0.tgz
```

Keep `private: true` until you deliberately prepare an npm release, choose/verify a registry name and set package ownership. GitHub publication works with this flag unchanged. After creating your repository, you may add its actual URL to package.json's repository/homepage/bugs metadata; no account or URL is guessed here.

Optionally create a GitHub release tagged `v0.10.0` and attach the library `.tgz`. The supplied source ZIP and tarball contain the same prepared version; publishing them remains your action. A public demo deployment can be configured later—no deployment workflow is included.
