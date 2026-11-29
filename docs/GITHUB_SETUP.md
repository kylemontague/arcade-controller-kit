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
- `.github/workflows/pages.yml`: tests and stages the browser files, then deploys them to GitHub Pages on pushes to `main` or a manual run after Pages is enabled.
- `.github/ISSUE_TEMPLATE/`: bug and feature forms, including hardware/firmware context and redaction reminders.
- `.github/pull_request_template.md`: concise changes and verification checklist.
- `.gitignore`: excludes generated packages, local reports, caches and system files.
- `.gitattributes` and `.editorconfig`: consistent text files and line endings.
- `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md`: Apache-2.0 original project and retained MIT QR-renderer terms.

The workflow follows the official [checkout](https://github.com/actions/checkout) and [setup-node](https://github.com/actions/setup-node) actions. The Tests workflow uses hosted runners with read-only repository permission. The separate Pages deployment job has the Pages and identity-token permissions required for publication. There is no dependency-install step because the runtime and test suite have no npm dependencies.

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

Optionally create a GitHub release tagged `v0.10.0` and attach the library `.tgz`. The supplied source ZIP and tarball contain the same prepared version; publishing them remains your action. The included Pages workflow can publish the browser demos after you enable Pages.

## Enable the hosted demo

1. Upload this project, including `.github/workflows/pages.yml`, to your repository.
2. Open **Settings → Pages**. Under **Build and deployment**, choose **GitHub Actions** as the source.
3. Open **Actions → Deploy demos to GitHub Pages → Run workflow**, selecting `main`. Later pushes to `main` deploy automatically. If your default branch has a different name, update `branches: [main]` in the workflow first.
4. When the deployment completes, open the site URL shown under Pages settings or the deployment environment.
5. Append `examples/qr-clay-range/` to that URL for the game, or `onboarding.html` for guided setup. The site root opens diagnostics.
6. Replace the placeholder URL in the README with your actual live game URL if you want a one-click Play demo link on GitHub.

GitHub account/repository names are not known to this bundle, so no live URL is guessed. A typical project address is `https://YOUR-ACCOUNT.github.io/YOUR-REPOSITORY/`. Include the repository segment when sharing a project-site URL.

`npm run build:pages` copies the browser distribution to `_site/` with its relative paths intact. It excludes tests, GitHub configuration, package archives and local reports. `_site/` is generated and should not be committed. The workflow runs `npm test` before deploying; failed tests prevent that deployment. No npm registry publication occurs.

The hosted demo offers the same explicit mouse simulation and physical BLE choices. Each player must grant Bluetooth access inside the hosted page. Browser permissions and local controller memory are scoped to the origin, so a localhost connection is not transferred to GitHub Pages. Disconnect other tabs before connecting there.

The Pages workflow has been prepared and its static output checked locally. It cannot be confirmed live until uploaded to your repository and enabled there. GitHub documents the required [Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) and [custom deployment workflow](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
