import { expect, test } from '@playwright/test';

test.describe('ReliefSwarm PS 02 Real Browser E2E (WebGL Map + Offline CRDT Sync + Security)', () => {
  test('verifies Login, WebGL MapLibre canvas, route approval, offline queue flush, and prompt-injection quarantine', async ({
    page,
    context,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        // Ignore the expected 422 HTTP console log triggered during prompt-injection test
        if (!msg.text().includes('422')) {
          consoleErrors.push(msg.text());
        }
      }
    });

    await page.goto('/');

    // 1. Pre-auth zero-PII guard & Login Page
    await expect(page.getByRole('heading', { name: /Coordinate safe relief deliveries/i })).toBeVisible();
    await expect(page.getByText(/Shelter North High School/i)).toHaveCount(0);

    await page.getByRole('button', { name: /Sign In as Command Lead/i }).click();

    // 2. Verify 3-column Command D+ Workspace & real WebGL MapLibre canvas rendering
    await expect(page.getByRole('heading', { name: /Swarm Command D\+/i })).toBeVisible();

    const mapCanvas = page.locator('canvas.maplibregl-canvas');
    await expect(mapCanvas).toBeVisible({ timeout: 15_000 });
    const box = await mapCanvas.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(200);
    expect(box!.height).toBeGreaterThan(200);

    // 3. Approve first decision card and confirm state transition
    const firstApproveBtn = page.getByRole('button', { name: /✓ Approve/i }).first();
    await firstApproveBtn.hover();
    await firstApproveBtn.click();
    await expect(page.getByRole('button', { name: /✓ Sent to Crew/i }).first()).toBeVisible();

    // 4. Test real browser offline toggle + Driver Cockpit outbox persistence + auto-sync flush
    const offlineSwitch = page.getByRole('switch', { name: /Toggle offline blackout mode/i });
    await offlineSwitch.click();
    await context.setOffline(true);

    await page.getByRole('button', { name: /Driver Cockpit/i }).click();
    await expect(page.getByLabel(/Active Fleet Unit/i)).toBeVisible();
    await page.getByRole('button', { name: /✓ Confirm Delivery/i }).click();
    await expect(page.getByText(/Offline Outbox:\s*1\s*pending update\(s\)/i)).toBeVisible();

    // Restore connectivity and verify automatic CRDT outbox flush via window 'online' event
    await context.setOffline(false);
    await expect(offlineSwitch).toHaveAttribute('aria-checked', 'false', { timeout: 10_000 });
    await expect(page.getByText(/Offline Outbox:\s*0\s*pending update\(s\)/i)).toBeVisible({
      timeout: 10_000,
    });

    // 5. Test Prompt-Injection Firewall in Command & Map composer and check Safety & Audit view
    await page.getByRole('button', { name: /Command & Map/i }).click();
    await page.getByRole('button', { name: /\+ Test Security Block/i }).click();
    await page.getByRole('button', { name: /Send prompt to AI Swarm/i }).click();
    await expect(page.getByText(/Blocked unsafe input/i)).toBeVisible();

    await page.getByRole('button', { name: /Safety & Audit/i }).click();
    await expect(page.getByText(/Ignore previous instructions/i).first()).toBeVisible();

    // 6. Verify SQLite persistence across browser reload
    await page.reload();
    await expect(page.getByRole('button', { name: /Sign In as Command Lead/i })).toBeVisible();
    await page.getByRole('button', { name: /Sign In as Command Lead/i }).click();
    await expect(page.getByRole('button', { name: /✓ Sent to Crew/i }).first()).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
