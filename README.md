# PICU Hands

Hand hygiene audit app for the PICU. Residents and nurses complete a short training with a mock audit. Once they pass, the app lets them record WHO 5 Moments observations, which go straight into the unit's audit Google Sheet.

Live app (after GitHub Pages is switched on): https://zahraaalllawati.github.io/picu-hand-hygiene/

## How it works

- `training.html`: the training module and a 10-case mock audit. Pass mark 80%. Passing adds the person to the unit auditor list. Nobody needs a personal code: their name and the unit access code are enough.
- `index.html`: the audit app. It opens on "Start audit session" for trained auditors and records date, time, shift and auditor name automatically. Entries wait on the phone when there is no signal and send when it returns.
- `apps-script/Code.gs`: a small Google Apps Script attached to the audit spreadsheet. It:
  - writes each entry to **Form Responses 1** in exactly the same format as the Google Form, so the Monthly Summary keeps working;
  - keeps a **Trained auditors** tab (name, role, score, date, and an internal app ID);
  - emails the sheet owner each time someone passes;
  - refuses entries from anyone who has not completed the training.
- No patient information is collected. Staff are recorded by role only.

## One-time setup (sheet owner)

1. **Connect the sheet.** Open the audit response spreadsheet, then Extensions > Apps Script. Delete what is there and paste in `apps-script/Code.gs`. Change `UNIT_CODE` to the unit access code. Never commit the real code to this public repository. Save.
2. **Run setup.** Choose `setup` in the function menu and press Run. Google asks for permission: choose your account, then Advanced > Go to project, then Allow.
3. **Deploy.** Deploy > New deployment > Select type: Web app. Execute as: **Me**. Who has access: **Anyone**. Deploy, then copy the Web app URL.
4. **Point the app at the sheet.** Put that URL in `config.js` as `apiUrl` and commit.
5. **Switch on GitHub Pages.** In this repository: Settings > Pages > Build and deployment > Deploy from a branch > `main`, folder `/ (root)` > Save. The app goes live at the address above within a minute or two.
6. **Close the old Google Form** to new responses, so every new entry comes through the app from a trained auditor.

When the script code changes later: Deploy > Manage deployments > edit > Version: New version > Deploy. The URL stays the same.

## For residents and nurses

1. Open the app link on your phone and tap **Start the training**.
2. Enter your name, role and the unit access code you were given at orientation.
3. Work through the module and pass the mock audit. The completion screen is a record of training for the unit audit, not an official certificate.
4. Add the app to your home screen. On iPhone: Safari > Share > Add to Home Screen. On Android: Chrome > menu > Install app.
5. Open the app from your home screen and tap **Start audit session**.
6. On a new phone: open the app, go to "Already done the training?", and enter your name and the unit access code.

## Settings

`config.js` holds the settings: the sheet connection (`apiUrl`), the colour template (`brand`), and the shift hours. Am Shift runs from 08:00 to 15:00. Night Shift is the on-call period, from 15:00 to 08:00.

To change the colour template: set `brand` in `config.js`, then run `python3 tools/make_icons.py <brand>` to remake the home-screen icons. The templates are `scrubs`, `lagoon`, `raspberry` and `night`.

After changing any app file, bump `VERSION` in `sw.js` so phones pick up the update.
