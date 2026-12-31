# Agility CMS & Management API TypeScript SDK

## Authentication & Setup

Every request needs an access token. Get one, set it on `Options`, and pass the options to `ApiClient`:

```typescript
import * as mgmtApi from "@agility/management-sdk";

const options = new mgmtApi.Options();
options.token = process.env.AGILITY_API_TOKEN!;

const apiClient = new mgmtApi.ApiClient(options);

const guid = "your-instance-guid";
const locale = "en-us";

const contentItem = await apiClient.contentMethods.getContentItem(22, guid, locale);
console.log(JSON.stringify(contentItem));
```

The SDK doesn't sign users in, store tokens or refresh them. Your code does that.

### Which token to use

| You're building | Use |
|---|---|
| A script, scheduled job, CI pipeline or other server-side automation | A [Personal Access Token](#personal-access-tokens) |
| An app where each person signs in with their own Agility account | [OAuth](#oauth-sign-in-for-apps) |

## Personal Access Tokens

A Personal Access Token (PAT) works without a browser sign-in and lasts up to two years.

1. In Agility, select your avatar, then **Personal Access Tokens** > **Create Token**.
2. Choose an expiry and copy the token. Agility shows it only once.
3. Store it as a secret, and set it as `options.token`.

A token acts as the user who created it, so that user needs access to every instance your code calls. Create a new token before the old one expires.

More: [Manage Personal Access Tokens in Agility](https://agilitycms.com/docs/developers/manage-personal-access-tokens) and [CI/CD & Automated Environments](./cicd.md).

## OAuth sign-in for apps

### Step 1: Send the user to sign in

```javascript
const params = new URLSearchParams({
  response_type: 'code',
  redirect_uri: 'https://yourapp.com/auth/callback',
  state: 'A_RANDOM_VALUE_YOU_CHECK_LATER',
  scope: 'openid profile email offline_access'
});

window.location.href = `https://mgmt.aglty.io/oauth/authorize?${params.toString()}`;
```

- **`redirect_uri` is required.** Without it the request returns a 400 error. It must use `https`; `http` is allowed only for `localhost` and `127.0.0.1`. It can't contain a `#` fragment.
- **`offline_access` gets you a refresh token.** Leave it out if you only need the access token.
- The user sees an Agility page asking them to allow access before they sign in.

### Step 2: Exchange the code for tokens

Agility sends the user back to your `redirect_uri` with `code` and `state`. Check that `state` matches the value you sent, then exchange the code from your server:

```javascript
const response = await fetch('https://mgmt.aglty.io/oauth/token', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/x-www-form-urlencoded'
  },
  body: new URLSearchParams({
    code: 'YOUR_AUTHORIZATION_CODE'
  })
});

if (!response.ok) throw new Error(`Sign-in failed: ${response.status}`);

const { access_token, refresh_token, expires_in } = await response.json();
```

A code lasts 60 seconds and works once.

### Step 3: Call the API

```javascript
const options = new mgmtApi.Options();
options.token = access_token;
const apiClient = new mgmtApi.ApiClient(options);
```

### Step 4: Refresh the access token

```javascript
const response = await fetch('https://mgmt.aglty.io/oauth/refresh', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    refresh_token: 'YOUR_REFRESH_TOKEN'
  })
});

// A 401 means the refresh token has expired or is no longer valid: ask the user to sign in again.
if (!response.ok) throw new Error(`Refresh failed: ${response.status}`);

const { access_token, refresh_token, expires_in } = await response.json();
```

### How long tokens last

| Token | Lasts |
|---|---|
| Authorization code | 60 seconds, one use |
| Access token | 24 hours (use `expires_in` rather than a fixed value) |
| Refresh token | 30 days from sign-in. After that, the user has to sign in again |
| Personal Access Token | The expiry you choose, up to two years |

Because a refresh token stops working after 30 days, don't use OAuth for unattended jobs. Use a Personal Access Token.

### Example: Express

```javascript
import crypto from 'node:crypto';

app.get('/auth/agility', (req, res) => {
  req.session.state = crypto.randomUUID();

  const params = new URLSearchParams({
    response_type: 'code',
    redirect_uri: 'https://yourapp.com/auth/callback',
    state: req.session.state,
    scope: 'openid profile email offline_access'
  });

  res.redirect(`https://mgmt.aglty.io/oauth/authorize?${params.toString()}`);
});

app.get('/auth/callback', async (req, res) => {
  const { code, state } = req.query;

  if (!state || state !== req.session.state) {
    return res.status(400).send('Invalid state parameter');
  }

  const response = await fetch('https://mgmt.aglty.io/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code })
  });

  if (!response.ok) return res.status(500).send('Authentication failed');

  req.session.tokens = await response.json();
  res.redirect('/dashboard');
});
```

## Troubleshooting

| What you see | Why | What to do |
|---|---|---|
| 400 from `/oauth/authorize`: "A redirect URI is required" | The request has no `redirect_uri` | Send one, or use a Personal Access Token |
| 401 from `/oauth/refresh` | The refresh token has expired or is no longer valid | Sign in again |
| 401 from an API call | The access token has expired or is wrong | Refresh it, or create a new Personal Access Token |
| 403 from an API call | The user doesn't have permission for this instance or action | Give the user access in Agility |

## Keep tokens safe

- Don't put tokens in source code. Use environment variables or a secret store.
- Don't send refresh tokens or Personal Access Tokens to the browser.
- Delete tokens you no longer use.

---

## Navigation
- [← Back to Main Documentation](../README.md)
- [CI/CD & Automated Environments](./cicd.md)
- [AssetMethods](./asset-methods.md)
- [BatchMethods](./batch-methods.md)
- [ContentMethods](./content-methods.md)
- [ContainerMethods](./container-methods.md)
- [InstanceMethods](./instance-methods.md)
- [InstanceUserMethods](./instance-user-methods.md)
- [ModelMethods](./model-methods.md)
- [PageMethods](./page-methods.md)
- [ServerUserMethods](./server-user-methods.md)
- [WebhookMethods](./webhook-methods.md)
- [Multi-Instance Operations](./multi-instance-operations.md) 