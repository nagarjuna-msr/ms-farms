# MS Farms Multi-Tenant SaaS Launch Guide (v6)

Step-by-step guide to activate live Google Sign-In, 7-day free trials, founder approval gating, variable UPI pricing, and dedicated starter Google Sheets.

Back to index: [README.md](./README.md)

---

## 1. Firestore Multi-Tenant Collections (`firestore.rules` v4)

| Collection / Doc | Access Model | Purpose |
| :--- | :--- | :--- |
| `/appAdmins/{email}` | Self-check (`get`) + Admin (`list/write`) | Verified lowercase Admin Gmail registry (zero enumeration) |
| `/appConfig/saas` | Public `get`, Admin-only `write` | Live variable `monthlyPrice`, `yearlyPrice`, `trialDays`, `requirePreApproval`, `upiId`, `upiPayeeName`, `supportWhatsApp`, `masterSheetCopyUrl` |
| `/accessRequests/{uid}` | Owner (`get`, anti-spoof `create`, proof-only `update`) + Admin (`all`) | Per-farm trial/approval status, server-checked `Timestamp` `expiresAt`, UPI UTR proof, and founder-assigned dedicated `assignedSheetUrl` |
| `/users/{uid}/farms/{farmId}` | Owner-only (`isOwner(uid) && hasActiveAccess(uid)`) | Strictly private farm ledger data — automatically locked on expiry or pause |

---

## 2. Go-Live Checklist (Takes ~3 Minutes)

1. **Authenticate Firebase CLI (Node 24+):**
   ```bash
   npx -y firebase-tools@latest login
   npx -y firebase-tools@latest projects:create ms-farms-prod --display-name "MS Farms"
   npx -y firebase-tools@latest use ms-farms-prod
   ```
2. **Enable Google Sign-In & Firestore Database:**
   - In Firebase Console → **Authentication → Sign-in method** → Enable **Google** and add `nagarjuna-msr.github.io` & `localhost` under **Authorized domains**.
   - Create Firestore database (`nam5` or `asia-south1` Mumbai for lowest India latency).
3. **Deploy Strict SaaS Security Rules:**
   ```bash
   npx -y firebase-tools@latest deploy --only firestore:rules
   ```
4. **Add Your Founder Admin Gmail (1 Document in Firestore Console):**
   - Collection: `appAdmins`, Document ID: `your-gmail@gmail.com` (lowercase)
   - Fields: `{ role: "superadmin", addedAt: "2026-12-31T00:00:00.000Z" }`
5. **Add Web App Config to GitHub Secrets (or Settings):**
   - Run `npx -y firebase-tools@latest apps:create WEB "MS Farms PWA"` and `apps:sdkconfig WEB`.
   - Set GitHub repo secrets `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` (already wired in `.github/workflows/deploy.yml`!).
6. **Sign In & Manage Everything from Your Phone:**
   - Sign in with your Admin Gmail → tap the gold **Admin** button in the top header to edit live variable prices (`₹299/mo`, `₹2,999/yr`, `7-day trial`), paste your UPI ID & Master Google Sheet `/copy` link, and approve farms in 1 tap!
