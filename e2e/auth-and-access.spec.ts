import { expect, test } from "@playwright/test";

const password = "E2E-only-password-2026";

async function signIn(page: import("@playwright/test").Page, email: string) {
  await page.goto("/da/login");
  // Let Next.js finish loading client bundles before filling the server-action form.
  await page.waitForLoadState("networkidle");

  const emailInput = page.locator('input[name="email"]');
  const passwordInput = page.locator('input[name="password"]');
  await emailInput.fill(email);
  await passwordInput.fill(password);
  await expect(emailInput).toHaveValue(email);
  await expect(passwordInput).toHaveValue(password);
  await page.getByRole("button", { name: "Log ind" }).click();
  await expect(page).toHaveURL(/\/da\/follows$/);
}

test("a member can reset a password once using a valid reset link", async ({ page }) => {
  const resetToken = "e2e-password-reset-token-2026";
  await page.goto(`/da/reset-password?token=${resetToken}`);
  // The reset page is the first form in this suite that submits immediately
  // after navigation. Wait for Next.js to hydrate its server action before
  // interacting with it, as we do for the other account flows below.
  await page.waitForLoadState("networkidle");
  await page.locator('input[name="password"]').fill("Password-after-reset-2026");
  await page.getByRole("button", { name: "Gem adgangskode" }).click();
  await expect(page).toHaveURL(/\/da\/login\?passwordReset=1$/);

  await page.goto("/da/login");
  await page.waitForLoadState("networkidle");
  await page.locator('input[name="email"]').fill("password-reset@e2e.branchesmap.test");
  await page.locator('input[name="password"]').fill("Password-after-reset-2026");
  await page.getByRole("button", { name: "Log ind" }).click();
  await expect(page).toHaveURL(/\/da\/follows$/);

  await page.goto(`/da/reset-password?token=${resetToken}`);
  await page.locator('input[name="password"]').fill("Another-password-after-reset-2026");
  await page.getByRole("button", { name: "Gem adgangskode" }).click();
  await expect(page).toHaveURL(/\/da\/reset-password\?invalid=1$/);
  const resetError = page.locator("main p[role='alert']");
  await expect(resetError).toHaveCount(1);
  await expect(resetError).toContainText("Linket er ugyldigt eller udløbet");
});

test("a member can sign in and sign out", async ({ page }) => {
  await signIn(page, "member@e2e.branchesmap.test");
  await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: "Log ud" }).click();
  await expect(page).toHaveURL(/\/da(?:\?.*)?$/);
  await page.goto("/da/login");
  await expect(page.getByRole("heading", { name: "Log ind" })).toBeVisible();
});

test("a member cannot enter the admin area", async ({ page }) => {
  await signIn(page, "member@e2e.branchesmap.test");
  await page.goto("/da/admin");
  await expect(page).toHaveURL(/\/da\/follows$/);
});

test("an admin cannot enter superadmin user management", async ({ page }) => {
  await signIn(page, "admin@e2e.branchesmap.test");
  await page.goto("/da/admin/users");
  await expect(page).toHaveURL(/\/da\/admin$/);
  await expect(page.getByRole("heading", { name: "Admin: brugere" })).toHaveCount(0);
});

test("a superadmin can open user management", async ({ page }) => {
  await signIn(page, "superadmin@e2e.branchesmap.test");
  await page.goto("/da/admin/users");
  await expect(page).toHaveURL(/\/da\/admin\/users$/);
  await expect(page.getByRole("heading", { name: "Admin: brugere" })).toBeVisible();
});

test("a superadmin can revoke a pending invitation", async ({ page }) => {
  await signIn(page, "superadmin@e2e.branchesmap.test");
  await page.goto("/da/admin/users");
  await page.waitForLoadState("networkidle");
  const revoke = page.getByRole("button", { name: "Tilbagekald: revocable-invite@e2e.branchesmap.test" });
  await revoke.click();
  await expect(page.getByText("Invitationen er tilbagekaldt.")).toBeVisible();
  await expect(revoke).toHaveCount(0);

  await page.goto("/da/invite/e2e-revocable-invite-token-2026");
  await expect(page.getByText(/Invitationen er ugyldig/)).toBeVisible();
});

test("a member can change the password while signed in", async ({ page }) => {
  const email = "account-change@e2e.branchesmap.test";
  const newPassword = "Changed-account-password-2026";
  await signIn(page, email);
  await page.goto("/da/account");
  await page.waitForLoadState("networkidle");
  await page.locator('input[name="currentPassword"]').fill("not-the-current-password");
  await page.locator('input[name="newPassword"]').fill(newPassword);
  await page.getByRole("button", { name: "Skift adgangskode" }).click();
  await expect(page.locator("main p[role='alert']")).toContainText("Den nuværende adgangskode er forkert");

  await page.waitForLoadState("networkidle");
  await page.locator('input[name="currentPassword"]').fill(password);
  await page.locator('input[name="newPassword"]').fill(newPassword);
  await page.getByRole("button", { name: "Skift adgangskode" }).click();
  await expect(page).toHaveURL(/\/da\/login\?passwordReset=1$/);

  await page.goto("/da/account");
  await expect(page).toHaveURL(/\/da\/login/);
  await page.waitForLoadState("networkidle");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(newPassword);
  await page.getByRole("button", { name: "Log ind" }).click();
  await expect(page).toHaveURL(/\/da\/account$/);
});

test("a member can delete their own account", async ({ page }) => {
  const email = "self-delete@e2e.branchesmap.test";
  await signIn(page, email);
  await page.goto("/da/account");
  await page.waitForLoadState("networkidle");
  await page.locator('input[name="deletePassword"]').fill(password);
  await page.locator('input[name="confirmDeletion"]').check();
  await page.getByRole("button", { name: "Slet min konto permanent" }).click();
  await expect(page).toHaveURL(/\/da\/login\?accountDeleted=1$/);
  await expect(page.getByRole("status")).toContainText("Din konto er slettet");

  await page.waitForLoadState("networkidle");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Log ind" }).click();
  await expect(page).toHaveURL(/\/da\/login\?error=invalid_credentials/);
});

test("the superadmin role can be transferred and handed back", async ({ page, context }) => {
  async function transferTo(targetEmail: string) {
    await page.goto("/da/admin/users");
    await page.waitForLoadState("networkidle");
    const select = page.locator('select[name="targetUserId"]');
    const value = await select.locator("option", { hasText: targetEmail }).first().getAttribute("value");
    await select.selectOption(value!);
    await page.locator('input[name="transferPassword"]').fill(password);
    await page.locator('input[name="confirmTransfer"]').check();
    await page.getByRole("button", { name: "Overdrag rollen" }).click();
    await expect(page).toHaveURL(/\/da\/login\?superadminTransferred=1$/);
  }
  async function signInToAdmin(email: string) {
    await context.clearCookies();
    await signIn(page, email);
  }

  await signInToAdmin("superadmin@e2e.branchesmap.test");
  await transferTo("E2E Admin (admin@e2e.branchesmap.test)");
  await signInToAdmin("superadmin@e2e.branchesmap.test");
  await page.goto("/da/admin/users");
  await expect(page).toHaveURL(/\/da\/admin$/);

  // Handing it back leaves the fixtures as they were for other tests.
  await signInToAdmin("admin@e2e.branchesmap.test");
  // "superadmin@" also ends in "admin@", so match the name that precedes the address.
  await transferTo("E2E Superadmin");
});

test("an administrator can choose the municipality the map starts on", async ({ page }) => {
  await signIn(page, "admin@e2e.branchesmap.test");
  await page.goto("/da/admin/home-map");
  await page.waitForLoadState("networkidle");

  try {
    await page.locator('select[name="startSlug"]').selectOption("koge");
    await page.getByRole("button", { name: "Gem startkommune" }).click();
    await expect(page.getByRole("status")).toContainText("Startkommunen er gemt");

    await page.goto("/da");
    await expect(page.locator("h2", { hasText: "Køge" }).first()).toBeVisible();

    // A link overrides the setting for one screen.
    await page.goto("/da?focus=soro");
    await expect(page.locator("h2", { hasText: "Sorø" }).first()).toBeVisible();
  } finally {
    await page.goto("/da/admin/home-map");
    await page.waitForLoadState("networkidle");
    await page.locator('select[name="startSlug"]').selectOption("naestved");
    await page.getByRole("button", { name: "Gem startkommune" }).click();
    await expect(page.getByRole("status")).toContainText("Startkommunen er gemt");
  }
});

test("a visitor can follow a municipality without an account, and the list lives in the browser", async ({ page }) => {
  await page.goto("/da/kommuner/naestved");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Følg kommune" }).click();
  await expect(page.getByRole("button", { name: "Følger" })).toBeDisabled();

  await page.goto("/da/follows");
  await expect(page.getByRole("heading", { name: /Næstved/i })).toBeVisible();
  await expect(page.getByText("Ny opdatering", { exact: true })).toHaveCount(0);

  // The server has no say in it: pretend the data changed since the visitor last looked.
  await page.evaluate(() => {
    const key = "jobvej:follows:v1";
    const stored = JSON.parse(window.localStorage.getItem(key) ?? "{}");
    stored.follows[0].seenVersion = "0000000000000000";
    window.localStorage.setItem(key, JSON.stringify(stored));
    window.dispatchEvent(new Event("jobvej:follows-changed"));
  });
  await expect(page.getByText("Ny opdatering", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Markér som set" }).click();
  await expect(page.getByText("Ny opdatering", { exact: true })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("heading", { name: /Næstved/i })).toBeVisible();

  await page.getByRole("button", { name: "Stop med at følge" }).click();
  await expect(page.getByText("Du følger ikke noget endnu")).toBeVisible();

  await page.goto("/da/kommuner/naestved");
  await page.getByRole("button", { name: "Følg kommune" }).click();
  await page.goto("/da/follows");
  await page.getByRole("button", { name: "Ryd alle mine data på denne enhed" }).click();
  await expect(page.getByText("Dine data er ryddet.")).toBeVisible();
  await expect(page.getByText("Du følger ikke noget endnu")).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem("jobvej:follows:v1"))).toBeNull();
});

test("an administrator can save the current map view as the start view", async ({ page }) => {
  const saveButton = page.getByRole("button", { name: "Gem som startvisning" });

  // Visitors never see the button.
  await page.goto("/da");
  await page.waitForLoadState("networkidle");
  await expect(page.locator("svg[role='img']")).toBeVisible();
  await expect(saveButton).toHaveCount(0);

  await signIn(page, "admin@e2e.branchesmap.test");
  await page.goto("/da");
  await page.waitForLoadState("networkidle");

  try {
    await expect(saveButton).toBeVisible();
    await saveButton.click();
    await expect(page.getByRole("status").filter({ hasText: "Startvisning gemt" })).toBeVisible();

    await page.goto("/da/admin/home-map");
    await expect(page.getByText(/En gemt startvisning bruges for/)).toBeVisible();
  } finally {
    await page.goto("/da/admin/home-map");
    await page.waitForLoadState("networkidle");
    const reset = page.getByRole("button", { name: "Brug automatisk placering" });
    if (await reset.count()) {
      await reset.click();
      await expect(page.getByText("Startvisningen er nulstillet")).toBeVisible();
    }
  }
});

test("an invited admin can accept the invitation only once", async ({ page }) => {
  await page.goto("/da/invite/e2e-invite-token-2026");
  await page.waitForLoadState("networkidle");
  await page.locator('input[name="password"]').fill("Invited-account-password-2026");
  await page.getByRole("button", { name: "Opret konto" }).click();
  await expect(page).toHaveURL(/\/da\/admin$/);

  await page.goto("/da/invite/e2e-invite-token-2026");
  await expect(page.getByText(/Invitationen er ugyldig/)).toBeVisible();
});

test("email verification is required before a new member can sign in", async ({ page }) => {
  await page.goto("/da/login");
  await page.waitForLoadState("networkidle");
  await page.locator('input[name="email"]').fill("unverified-login@e2e.branchesmap.test");
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Log ind" }).click();
  await expect(page).toHaveURL(/\/da\/verify-email\?sent=1(?:&.*)?$/);

  await page.goto("/da/verify-email/confirm?token=e2e-email-verify-token-2026");
  await page.waitForLoadState("networkidle");
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Bekræft min e-mail" }).click();
  await expect(page).toHaveURL(/\/da\/login\?verified=1/);
  await signIn(page, "pending-verify@e2e.branchesmap.test");
});

test("a kiosk signs out an existing session and offers no sign-in", async ({ page }) => {
  await signIn(page, "member@e2e.branchesmap.test");

  await page.goto("/da?kiosk=1");
  await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("button", { name: "Log ud" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Log ind" })).toHaveCount(0);

  // The lock stays after the query flag is gone.
  await page.goto("/da/login");
  await expect(page).toHaveURL(/\/da\?kiosk=1$/);
  await page.goto("/da/follows");
  await expect(page).toHaveURL(/\/da\?kiosk=1$/);

  // Releasing the device does not bring the old session back.
  await page.goto("/da/admin?kiosk=0");
  await expect(page).toHaveURL(/\/da\/login/);
});

test("kiosk mode exposes the kiosk manifest and QR handoff", async ({ page }) => {
  await page.goto("/da?kiosk=1");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest-kiosk.webmanifest");
  await expect(page.locator("aside img")).toHaveAttribute("alt", /.+/);

  const manifestResponse = await page.request.get("/manifest-kiosk.webmanifest");
  expect(manifestResponse.ok()).toBeTruthy();
  await expect(manifestResponse.json()).resolves.toMatchObject({ start_url: "/da?kiosk=1", display: "fullscreen" });
});
