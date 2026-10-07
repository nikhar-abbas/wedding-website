# RSVP Apps Script setup

1. Create a Google Sheet for the RSVP responses. The script will create a
   `Responses` sheet with `timestamp`, `name`, and `answer` headers if needed.
2. In that Sheet, open **Extensions > Apps Script**.
3. Replace the editor contents with `apps-script/Code.gs` from this repository
   and save it.
4. Open **Project Settings**. Under **Script Properties**, add:
   - Property: `NOTIFY_EMAIL`
   - Value: the owner's email address

   This address is stored in Google Apps Script, not in this repository.
5. Run a function once from the Apps Script editor and approve the requested
   Google permissions. The owner can run `doGet` for this authorization step.
   If permissions are changed in the code later, run a function once to
   re-authorize before redeploying.
6. Choose **Deploy > New deployment**, select **Web app**, set **Execute as** to
   **Me**, and set **Who has access** to **Anyone**. Deploy and copy the URL
   ending in `/exec`.
7. Paste that `/exec` URL into `ENDPOINT_URL` near the top of `script.js`.
8. To update the script later, save the code and edit the existing deployment
   to create a new version. The `/exec` URL stays the same for that deployment.

For a safe test, use a fake name:

```sh
curl -sL \
  -H 'Content-Type: text/plain;charset=utf-8' \
  --data '{"name":"Test Guest","answer":"yes","website":""}' \
  'PASTE_YOUR_EXEC_URL_HERE'
```

The expected output is `{"ok":true}`; the first request, before the redirect, is
what writes the row.

Check the `Responses` sheet for the row and use the Apps Script **Executions**
view for execution logs and errors. The `/exec` URL is public: anyone who finds
it can send requests, so the script validates input and applies basic spam
limits. The `/exec` URL is expected to be in `script.js` and is public. Only
the Sheet contents, guest data, and the `NOTIFY_EMAIL` address must never be
committed to this repository.
