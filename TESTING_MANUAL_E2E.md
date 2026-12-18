# Billing On Hands — Manual End-to-End (E2E) Test Suite & Checklist

This manual test suite covers all core modules, business modes (including the newly added Liquor Shop mode), 30-day trial & license activation workflows, and client-isolated cloud sync readiness.

---

## Module 1: First-Time Setup & Business Mode Locking
- [ ] **TC-1.1 Clean Installation Wizard**: Open the app with a wiped/clean database. Verify that the Business Mode selection screen appears.
- [ ] **TC-1.2 Mode Locking**: Select a business mode (e.g., *Wine Shop & Liquor Store* or *Restaurant*), check the confirmation box, and click **Confirm & Lock Business Mode**. Verify the mode is permanently locked for the session/installation and defaults to username `admin`.

---

## Module 2: Trial Period & License Key Activation
- [ ] **TC-2.1 Default 30-Day Free Trial**: Go to **Settings -> Cloud Plan & Sync Readiness**. Verify that the initial state displays an active 30-day trial and `planTier: "local"`.
- [ ] **TC-2.2 License Key Input**: Enter a valid license key (e.g., generated from `public.licenses`) matching your `clientId`.
- [ ] **TC-2.3 Plan Upgrade & Activation**: Click **Activate License**. Verify that the status updates to `active`, the plan tier switches to `remote` (if a remote key was used), and cloud sync capability unlocks.
- [ ] **TC-2.4 Expired / Invalid Key Handling**: Enter an invalid or expired key and verify that the system correctly rejects it with a clear error message.

---

## Module 3: Liquor Shop & Wine Shop Business Mode
- [ ] **TC-3.1 Brand & Product Master**: Add a new liquor product specifying brand name, category, volume size (e.g., 750ml vs 180ml as separate stock items), case-to-bottle conversion ratio (e.g., 1 Case = 12 Bottles), MRP, and purchase rate.
- [ ] **TC-3.2 Purchase Entry & Inward**: Create a purchase entry for a supplier with case quantity and loose bottles. Save and post the purchase.
- [ ] **TC-3.3 Stock Ledger Impact**: Verify that inventory increases accurately (cases × conversion + loose bottles) and landed cost is updated without double-counting.
- [ ] **TC-3.4 Counter Sales & Wholesale**: Perform a counter sale or wholesale bill. Verify that stock is deducted correctly and bill totals, taxes, and TCS (Tax Collected at Source) are calculated accurately.
- [ ] **TC-3.5 Daily Closing**: Run the daily closing report for the liquor shop and verify opening stock, inward, sales, and closing stock balance.

---

## Module 4: Other Business Modes & Regression Test
- [ ] **TC-4.1 Restaurant & Cafe Mode**: Switch to or test Restaurant mode; verify table sections (T-1 to T-4), running dine-in bills, KOT (Kitchen Order Ticket), and checkout.
- [ ] **TC-4.2 Service Centre Mode**: Test job card creation, equipment intake, diagnosis, technician assignment, and spare parts billing.
- [ ] **TC-4.3 Kirana / Retail / Medical**: Verify that standard barcode scanning, loose items, and batch/expiry tracking function correctly.

---

## Module 5: Client-Isolated Cloud Sync & Tenant Security
- [ ] **TC-5.1 Tenant Isolation (RLS)**: Verify via database queries that queries executed by tenant A cannot read or modify tenant B's records in Supabase.
- [ ] **TC-5.2 Local-Only Outbox Isolation**: Verify that local-only tenants store transactions exclusively in local json storage (`data/db.json`) with zero cloud outbound requests.
- [ ] **TC-5.3 Factory Reset Safety**: Perform a **"Wipe All Data & Fresh Start"** in Settings. Verify that only the local client's state is reset while remote cloud tenants and other client records in Supabase remain untouched.

---

## Module 6: License Key Generation, Owner Login, and Customer Onboarding Workflow (Admin Guide)

This section outlines how you (as the software provider / administrator) generate keys, assign them to customers, and how customers log in for the first time.

### 6.1 Generating and Managing License Keys (Admin Workflow)
- [ ] **TC-6.1.1 Database License Entry**: Insert a new license record into the Supabase `public.licenses` table for each subscribing customer:
  ```sql
  INSERT INTO public.licenses (license_key, client_id, customer_name, plan_tier, status)
  VALUES ('BOH-REMOTE-WINE-77789', 'client_wine_01', 'Shree Wine Mart Akola', 'remote', 'active');
  ```
- [ ] **TC-6.1.2 Plan Assignment**: Ensure `plan_tier` is correctly set (`local` for offline-only, `remote` for cloud-synced desktop/web users).
- [ ] **TC-6.1.3 Delivery to Customer**: Provide the generated key (`BOH-REMOTE-WINE-77789`) securely to the customer via WhatsApp or Email along with their temporary login credentials.

### 6.2 Customer First-Time Login & Credential Setup
- [ ] **TC-6.2.1 Initial Startup**: The customer installs or opens the app. The Welcome Setup Wizard appears.
- [ ] **TC-6.2.2 Default Owner Credentials**: The system initializes the primary owner account with username `admin` and a default secure password (or prompts the user to set their custom store owner credentials).
- [ ] **TC-6.2.3 Staff Accounts Management**: Once logged in as `admin`, navigate to **Settings -> Users & Permissions** to create restricted staff accounts (e.g., Cashier, Manager) as needed.
