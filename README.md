# Volunteer hours

A small web app for a student to record volunteer hours, have a supervisor sign them off in
person, and print the record for school.

It has no accounts and no tracking, and your record is never sent to a server. It stays in the
browser on your device.

| Log | Sign off | Record | Backup |
| --- | --- | --- | --- |
| ![Log hours screen](docs/log.png) | ![Supervisor sign-off screen](docs/sign-off.png) | ![Record screen](docs/record.png) | ![Backup screen](docs/backup.png) |

All names, places and hours in these pictures are made up.

## Using it

1. **Log.** Enter the date, the organization, what you did, and the hours and minutes. Press
   *Add entry*. You can *Edit* or *Delete* an entry, and *Undo* a delete straight away.
   Changing and saving a signed entry removes its sign-off.
2. **Sign off.** Hand the device to your supervisor. They pick the organization, untick anything
   that is not correct, type their name and role, may draw a signature, tick the box to confirm,
   and press *Sign off*. A sign-off cannot be undone, but editing an entry removes its sign-off.
3. **Record.** Add your name and, if you want, a goal in hours. Press *Print record*. The
   printout has your totals, the hours for each organization, the sign-offs, and blank lines
   for an ink signature where hours are not signed.
4. **Backup.** Press *Save backup file* often, and keep the file somewhere safe.
   *Restore from backup* replaces what is on the device, after you confirm.

To keep it like an app, use your browser's *Add to Home Screen*. After the first visit it also
works without the internet.

## Setup

There is no build step.

Run it on your own computer (needs [Node.js](https://nodejs.org) 22 or newer):

```sh
npm start
```

Then open <http://localhost:8080/>.

### Hosting on GitHub Pages

In the repository, go to *Settings > Pages*, choose *Deploy from a branch*, then `main` and
`/ (root)`. Open the `https://` address that GitHub shows you.

## Privacy

- Your name, hours and sign-offs are stored in your browser only. Nothing is uploaded.
- The app loads files only from its own address. The web host can see ordinary visit logs.
- Backup files are plain, unencrypted files. Printouts and backups hold names and signatures.
  Look after them.

## Tests

```sh
npm ci
npx playwright install chromium   # first time only
npm test                          # logic tests
npm run test:e2e                  # browser tests at phone size
npm run screenshots               # remakes docs/*.png
```

## Limitations

- **A sign-off is not proof.** The student holds the device and could type or draw a sign-off,
  or edit a backup file and restore it. Schools should contact the organization to confirm, or
  ask for an ink signature.
- Sign-off is in person, on the student's device. There is no remote signing link.
- One device only. There is no sync.
- Clearing the browser's data deletes the record. Save backups.
- Safari may delete data for sites that are not added to the Home Screen.
- Other web pages served from the same address (for example other GitHub Pages projects of the
  same account) could read the stored record.
- No encryption and no passwords. Anyone using the device can see and change the record.
  Backup files hold names and signatures in plain text.
- Not every school accepts a record like this. Check whether your school has its own form.
- Not tested on physical phones, with real touch, in Safari or Firefox, with a screen reader,
  or on a paper printer. Browser tests use Chromium's phone emulation.
- English only.
- Limits: 5,000 entries; 100 characters for names, roles and organizations; 300 for what you
  did; time in whole minutes; a goal in whole hours, up to 10,000; no more than 24 hours in one
  day.

## License

[MIT](LICENSE). The app ships no third-party code; see [THIRD_PARTY.md](THIRD_PARTY.md) for the
development tools.
