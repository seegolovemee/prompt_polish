# Privacy Policy — Prompt Polish

**Last updated: June 25, 2026**

## Overview

Prompt Polish is a Chrome browser extension that helps you improve your AI prompts. This policy explains what data the extension handles and how.

## Data We Collect

**We collect no data.** Prompt Polish does not have its own servers, does not create user accounts, and does not transmit any information to the developer.

## Data Stored Locally

The extension stores the following in your browser's local storage (`chrome.storage.sync`):

| Item | Purpose |
|------|---------|
| API provider preference (OpenAI / Anthropic) | Remember your chosen provider |
| API key you enter | Authenticate requests to the AI provider |
| Model name | Remember your chosen model |
| Language preference | Remember output language setting |
| Per-site on/off toggles | Remember which sites the extension is active on |
| Debounce timer & minimum character settings | Remember your trigger preferences |

This data:
- **Never leaves your device to us.** It is not sent to any server operated by the extension developer.
- Is synced by Chrome across your own signed-in devices via Google's standard Chrome Sync infrastructure (subject to Google's own privacy policy).

## Data Sent to Third Parties

When the extension optimizes a prompt, it sends the text of that prompt directly to the AI provider whose API key you supplied:

- If you use an **OpenAI** key → your prompt is sent to `api.openai.com`
- If you use an **Anthropic** key → your prompt is sent to `api.anthropic.com`

These requests are made directly from your browser using your own API key. Your prompts are governed by the respective provider's privacy policy and terms of service:

- OpenAI: https://openai.com/policies/privacy-policy
- Anthropic: https://www.anthropic.com/privacy

The extension developer has no access to these API calls, your prompts, or the responses.

## Permissions Used

| Permission | Reason |
|-----------|--------|
| `storage` | Save your settings locally |
| `host_permissions` for AI chat sites | Inject the "Optimize" button into supported chat interfaces |

No permissions are requested beyond what is listed above.

## Children's Privacy

This extension is not directed at children under 13 and does not knowingly collect any information from children.

## Changes to This Policy

If this policy changes materially, the updated date at the top will reflect it. Continued use of the extension after a change constitutes acceptance of the new policy.

## Contact

For questions or concerns, open an issue on the GitHub repository:
https://github.com/Jason9014/prompt-optimizer
