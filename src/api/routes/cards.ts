import { Hono } from "hono";
import { validator } from "hono-openapi";
import { ListCardsResponse, UpdateCardsRequest, UpdateCardsResponse } from "../../contract/card";
import { type CardDeps, listCards, updateCards } from "../../usecase/card/cards";
import { toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";
import { toId, toText } from "../to-domain";
import { cardResponse } from "../to-response";

/** GET・PUT /api/cards（要件 §5.4、domain-design §7.1） */
export const cardRoutes = (deps: CardDeps) =>
  new Hono()
    .get(
      "/cards",
      documented("カードの一覧", {
        status: 200,
        description: "カードの一覧",
        schema: ListCardsResponse,
      }),
      async (c) => {
        const result = await listCards(deps);
        return result.isOk()
          ? c.json({ cards: result.value.map(cardResponse) }, 200)
          : fail(c, toFailure(result.error));
      },
    )
    .put(
      "/cards",
      documented("カードの一覧を更新する", {
        status: 200,
        description: "更新後の一覧",
        schema: UpdateCardsResponse,
      }),
      validator("json", UpdateCardsRequest, onInvalid),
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
