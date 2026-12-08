import { Result } from "better-result";
import type { Settings } from "../../domain/settings/settings";
import type { Clock, SettingsRepository, SetupRepository } from "../ports";
import { requireSetup } from "../setup/require-setup";

export type SettingsDeps = {
  readonly setup: SetupRepository;
  readonly settings: SettingsRepository;
  readonly clock: Clock;
};

export const getSettings = (deps: SettingsDeps) =>
  Result.gen(async function* () {
    const { settings } = yield* Result.await(requireSetup(deps.setup));
    return Result.ok(settings);
  });

export const updateSettings = (deps: SettingsDeps, settings: Settings) =>
  Result.gen(async function* () {
    yield* Result.await(requireSetup(deps.setup));
    return Result.ok(yield* Result.await(deps.settings.save(settings, deps.clock.now())));
  });
