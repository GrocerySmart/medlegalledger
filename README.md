# MedLegal Tracker

Case and billing tracker for California medical-legal evaluators (QME, AME, IME). Log each evaluation, see the fee from the ML200–ML204 schedule with page overage, track supplemental requests and 30-day report deadlines, and see billed versus take-home pay by month and by management company.

Live site: https://medlegalledger.com

## How it fits together

| Part | Where | What it does |
| --- | --- | --- |
| Website | `index.html` in this repository, published free by GitHub Pages | The whole app. Works on phone and laptop. |
| Fee schedule | `fees.json` | Every California Medical-Legal Fee Schedule (8 CCR §9795) with the date it starts. A case uses the schedule in force on its date. A monthly scheduled check adds new schedules here. |
| Sync | `apps-script/Code.gs`, a Google Apps Script web app in the owner's Google account | Keeps cases, supplementals and settings in a private Google Sheet ("MedLegal Tracker Data") so every device matches. |
| Domain | `CNAME` | medlegalledger.com, managed in Squarespace Domains. |

## Sync setup (one time)
1. At script.google.com, create a project, paste in `apps-script/Code.gs`, save, and run `setup`. The log shows the sheet link and the sync code.
2. Deploy → New deployment → Web app → Execute as **Me**, access **Anyone** → Deploy. Copy the web app address.
3. In MedLegal Tracker → Settings → Sync, paste the address and the sync code on each device.

The sync code is private. Never put it in this repository.

## Adding a new fee schedule
Add a new object to `fees.json` with its `from` date. Never edit or remove an older entry: older cases keep the rates of their date of service.

## Privacy
Use applicant initials and case numbers, not full names. No case data is stored in this repository.
