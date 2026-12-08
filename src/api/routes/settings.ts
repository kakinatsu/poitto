import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { UpdateSettingsRequest } from "../../contract/settings";
import { getSettings, type SettingsDeps, updateSettings } from "../../usecase/settings/settings";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { toSettings } from "../to-domain";
import { settingsResponse } from "../to-response";

export const settingsRoutes = (deps: SettingsDeps) =>
  new Hono()
    .get("/settings", async (c) => {
      const result = await getSettings(deps);
      return result.isOk()
        ? c.json(settingsResponse(result.value), 200)
        : fail(c, toFailure(result.error));
    })
    .put(
      "/settings",
      zValidator("json", UpdateSettingsRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const result = await updateSettings(deps, toSettings(c.req.valid("json")));
        return result.isOk()
          ? c.json(settingsResponse(result.value), 200)
          : fail(c, toFailure(result.error));
      },
    );
