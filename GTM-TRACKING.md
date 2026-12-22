# Enquiry tracking

Container `GTM-NS9GJ7VZ` loads once from the root layout on every page, including `/thank-you`. The standard head loader and body noscript fallback are installed.

All enquiry variants share `LeadForm`. Only an HTTP-success response with `{ "ok": true }` redirects to `/thank-you`. Failed submissions stay on the form.

## Events

| Event | When |
| --- | --- |
| `form_submit` | The enquiry endpoint confirms success, before navigation. |
| `thank_you_view` | The thank-you page mounts, including direct visits and refreshes. |
| `generate_lead` | The thank-you page is reached after a confirmed successful enquiry. Consumed once; direct visits and refreshes do not repeat it. |

`generate_lead` includes `source`, `configuration`, `budget`, `form_variant`, and `page_path`. It does not include name, phone, or pincode.

## Container configuration

In GTM, use a **Custom Event** trigger named `generate_lead` for the conversion tag, then preview and publish the container. Use one conversion trigger; using both the thank-you URL and `generate_lead` for the same conversion can double count. Container configuration and publishing are separate from the website implementation.

The website queues one event in `window.dataLayer` even if the async GTM download has not completed. Browser blockers can prevent GTM from loading. The optional direct GA4 integration uses a separate `ga4DataLayer` queue to avoid processing the same event twice in GTM. Existing optional Meta integration remains available through environment variables; avoid configuring duplicate destination tags in GTM if those integrations are enabled.

## Validation

On 22 December 2026, browser checks with the enquiry endpoint mocked and the published GTM runtime loaded confirmed one `form_submit`, one `thank_you_view`, and one `generate_lead` for the site-visit modal, brochure modal, final enquiry, floating priority form, and mobile chatbot. Failed submissions did not generate a conversion, and refreshing the thank-you page did not repeat it. No test leads or conversion requests were sent to live destinations.

The published `GTM-NS9GJ7VZ` container was version 1 with zero tags and zero trigger rules. Configure and publish the destination tag with a `generate_lead` Custom Event trigger in GTM before expecting live conversion delivery.
