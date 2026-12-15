# Quality Post

Quality Post parcels use enabled universal providers. There is no dedicated adapter.

Grupo Qualitypost operates Mexican parcel and last-mile delivery services.

## Why there is no adapter

No current public number shows a history: the only one known, from an archived lookup on the
former tracker, is no longer known to it.

## Retrieval

The [guest tracker](https://wstracking.qualitypost.com.mx/portal_seguimiento) opens a
number from `info`. Its form posts `action=tracking`, `id_rastreo` and a reCAPTCHA v2
response to the same page. Opening the deep link only fills the form.

The [former tracker](https://tracking.qualitypost.com.mx/newtracking/seguimiento_envio)
reads `id` without a CAPTCHA. An unknown number reads that the code is not assigned to
Quality Post.

[Zeus](https://app.qualitypost.com.mx/) asks for an employee identifier and PIN.
No official Android guest-tracking package has been identified.

## Testing

Provider live-test inputs and commands are in the
[provider READMEs](../../providers/README.md).
