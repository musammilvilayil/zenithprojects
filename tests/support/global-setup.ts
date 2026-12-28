import { drop, rebuild } from "./databases";

export async function setup(): Promise<void> {
  await rebuild("zenith_manager_test");
}

export async function teardown(): Promise<void> {
  for (let worker = 1; worker <= 16; worker += 1) await drop(`zenith_manager_test_${worker}`);
}
