import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { UpdateCardsRequest } from "../../contract/card";
import { type CardDeps, listCards, updateCards } from "../../usecase/card/cards";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { toId, toText } from "../to-domain";
import { cardResponse } from "../to-response";

/** GET・PUT /api/cards（要件 §5.4、domain-design §7.1） */
export const cardRoutes = (deps: CardDeps) =>
  new Hono()
    .get("/cards", async (c) => {
      const result = await listCards(deps);
      return result.isOk()
        ? c.json({ cards: result.value.map(cardResponse) }, 200)
        : fail(c, toFailure(result.error));
    })
    .put(
      "/cards",
      zValidator("json", UpdateCardsRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const body = c.req.valid("json");
        const result = await updateCards(
          deps,
          body.cards.map((input) => ({
            id: input.id === null ? null : toId<"Card">(input.id),
            name: toText(input.name),
            archived: input.archived,
          })),
        );
        return result.isOk()
          ? c.json({ cards: result.value.map(cardResponse) }, 200)
          : fail(c, toFailure(result.error));
      },
    );
