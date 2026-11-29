# Building Fieldkit AI

How to build, sign and release the app. To install it, see the [README](../README.md#install).

## Build with GitHub Actions

Every push to `main` and every `v*` tag runs `.github/workflows/android.yml`:

1. `typecheck` runs `npm ci` and `npx tsc --noEmit`.
2. `apk` builds `assembleRelease` for `arm64-v8a` and uploads the APK and its `.sha256`
   as the `fieldkit-apk` artifact. On a `v*` tag it also attaches both files to a GitHub
   Release.

To build all four ABIs, run the workflow by hand (Actions > Android > Run workflow) and
tick `all_abis`.

To publish a release:

```bash
git tag v0.1.0
git push origin v0.1.0
```

## Signing key

Without signing secrets the workflow signs with the public React Native debug key and
prints a warning. Anyone can sign an update with that key, so set up your own before you
rely on the app.

1. Generate a keystore (keytool ships with any JDK):

   ```bash
   keytool -genkeypair -v -keystore fieldkit-release.jks -alias fieldkit -keyalg RSA -keysize 4096 -validity 10000
   ```

2. Base64-encode it.

   Linux:

   ```bash
   base64 -w0 fieldkit-release.jks > fieldkit-release.jks.b64
   ```

   macOS:

   ```bash
   base64 -i fieldkit-release.jks -o fieldkit-release.jks.b64
   ```

   PowerShell:

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\fieldkit-release.jks")) | Set-Content -NoNewline fieldkit-release.jks.b64
   ```

3. Add four repository secrets (Settings > Secrets and variables > Actions), or with `gh`:

   ```bash
   gh secret set ANDROID_KEYSTORE_BASE64 < fieldkit-release.jks.b64
   gh secret set ANDROID_KEYSTORE_PASSWORD
   gh secret set ANDROID_KEY_ALIAS --body fieldkit
   gh secret set ANDROID_KEY_PASSWORD
   ```

4. Back up `fieldkit-release.jks` and both passwords somewhere other than this machine,
   for example a password manager. Android only installs an update signed with the same
   key. If the key is lost, the only way to update is to uninstall the app, which deletes
   its downloaded models and chats.

Delete the `.b64` file once the secret is set. Never commit the keystore.

Moving from a debug-signed build to a release-signed build also needs one uninstall,
because the keys differ.

## Install from a computer

With USB debugging on (Settings > About phone > Software information > tap Build number
seven times, then Developer options > USB debugging):

```bash
adb install -r fieldkit-v0.1.0-abc1234.apk
```

## Rebrand

`scripts/rebrand.sh` renames the app in one step:

```bash
scripts/rebrand.sh "Fieldkit AI" com.bth0mp.fieldkit
```

It sets the Android `app_name` (escaped for XML and Android string resources), the
`applicationId`, the `.dev` debug id in `package.json`, `displayName` in `app.json`, and
`BRAND.name` in `src/config/branding.ts`. On Windows, run it from Git Bash. Changing the
application id makes Android treat the app as a new one.

## Build locally

Needs Node 22.23.4 or newer, JDK 17, and the Android SDK with NDK `27.1.12297006`.

```bash
npm ci
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

The APK is written to `android/app/build/outputs/apk/release/app-release.apk`.

Checks:

```bash
npx tsc --noEmit
npx jest --forceExit
```

## Open-source notices

The app lists every bundled component and its license under About > Open-source
licenses. After adding or upgrading a dependency, regenerate that list:

```bash
node scripts/gen-notices.js
```

Do not upgrade llama.rn without testing Gemma 4 and Qwen3.5 GGUF files again.
