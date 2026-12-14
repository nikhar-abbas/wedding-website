# Address Apps Script setup

The Apps Script accepts address submissions from the site, validates them,
appends one row to the `Addresses` sheet, and can email the owner. It does not
call any geocoder or other outside service.

- Only requests with `"type": "address"` are accepted; anything else returns
  `invalid_payload`.
- A hidden `website` honeypot field silently drops bot submissions: the script
  returns `{"ok":true}` without writing a row.
- A duplicate (same name, address line 1 and postal code) within 60 seconds
  returns `{"ok":true}` without adding a second row.
- More than 30 rows in the last minute returns `rate_limited`.
- If `NOTIFY_EMAIL` is set, the owner gets one email per new address, with the
  subject `Wedding address: <name>`.

## Addresses sheet

The script creates an `Addresses` sheet if needed and writes this header row
when the sheet is empty:

```
Timestamp, Name, Address Line 1, Address Line 2, City, State / Region, Postal Code, Country, Email
```

## Deploy steps

1. Create a Google Sheet for the address submissions. The script creates the
   `Addresses` sheet and its header row on first use.
2. In that Sheet, open **Extensions > Apps Script**.
3. Replace the editor contents with `apps-script/Code.gs` from this repository
   and save it.
4. Open **Project Settings**. Under **Script Properties**, add:
   - Property: `NOTIFY_EMAIL`
   - Value: the owner's email address

   This address is stored in Google Apps Script, not in this repository. The
   property is optional; without it, no emails are sent.
5. Run a function once from the Apps Script editor and approve the requested
   Google permissions. The owner can run `doGet` for this authorization step.
   If permissions are changed in the code later, run a function once to
   re-authorize before redeploying.
6. Choose **Deploy > New deployment**, select **Web app**, set **Execute as** to
   **Me**, and set **Who has access** to **Anyone**. Deploy and copy the URL
   ending in `/exec`.
7. Paste that `/exec` URL into `ENDPOINT_URL` near the top of `script.js`.
8. Every time you change `Code.gs`, choose **Deploy > Manage deployments**, edit
   the existing deployment, select **New version**, and deploy. The `/exec` URL
   stays the same for that deployment.

## Request payload

The site sends a `POST` with `Content-Type: text/plain;charset=utf-8` and a
JSON body:

```json
{
  "type": "address",
  "name": "Test Guest",
  "addressLine1": "123 Example Street",
  "addressLine2": "",
  "city": "Springfield",
  "region": "IL",
  "postalCode": "62701",
  "country": "US",
  "website": ""
}
```

`country` is a two-letter country code. `region` is a two-letter state code for
the US and free text for other countries. `website` must be empty; it is the
honeypot field.

## Test with curl

Use fake data only. Replace the URL with your `/exec` URL:

```sh
curl -sL \
  -H 'Content-Type: text/plain;charset=utf-8' \
  --data '{"type":"address","name":"Test Guest","addressLine1":"123 Example Street","addressLine2":"","city":"Springfield","region":"IL","postalCode":"62701","country":"US","website":""}' \
  'PASTE_YOUR_EXEC_URL_HERE'
```

The expected output is `{"ok":true}`. The first request writes the row; curl
then follows the redirect with a `GET`, which returns the same `{"ok":true}`
response. Check the `Addresses` sheet for the new row. Use the Apps Script
**Executions** view for logs and errors.

## Error codes

| Error | Meaning |
| --- | --- |
| `invalid_payload` | The body is not a JSON object, or `type` is not `"address"`. |
| `invalid_json` | The body is not valid JSON. |
| `invalid_address` | One or more address fields failed validation. |
| `busy` | The script lock could not be taken within 5 seconds. Try again. |
| `rate_limited` | More than 30 submissions in the last minute. |
| `server_error` | The row could not be written. Check the Executions log. |
| `body_too_large` | The body is longer than 3000 characters. |
| `missing_body` | The request has no body. |

## Privacy

While a guest types in the address line 1 field, the browser sends the partial
address text to Photon (`photon.komoot.io`) to show suggestions. The server
never sends guest data to any third party. The `/exec` URL is public, so the
script validates input and applies basic limits; guest data and the
`NOTIFY_EMAIL` address must never be committed to this repository.
