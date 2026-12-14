import { Result } from "better-result";
import {
  type Card,
  type CardInput,
  type CardUpdateError,
  planCardUpdate,
} from "../../domain/card/card";
import type { CardRepository, CardsChanged, Clock, SetupRepository } from "../ports";
import { type NotSetUp, requireSetup } from "../setup/require-setup";

export type CardDeps = {
  readonly setup: SetupRepository;
  readonly cards: CardRepository;
  readonly clock: Clock;
};

/** カードの一覧（GET /api/cards）。アーカイブ済みを含む */
export const listCards = (
  deps: Omit<CardDeps, "clock">,
): Promise<Result<readonly Card[], NotSetUp>> =>
  Result.gen(async function* () {
    yield* Result.await(requireSetup(deps.setup));
    return Result.ok(await deps.cards.list());
  });

/** カードの一覧の更新（PUT /api/cards、要件 §5.4、domain-design §7.1） */
export const updateCards = (
  deps: CardDeps,
  inputs: readonly CardInput[],
): Promise<Result<readonly Card[], NotSetUp | CardUpdateError | CardsChanged>> =>
  Result.gen(async function* () {
    yield* Result.await(requireSetup(deps.setup));
    const current = await deps.cards.snapshot();
    const writes = yield* planCardUpdate(current.cards, inputs, deps.clock.now());
    return Result.ok(yield* Result.await(deps.cards.save(writes, current.revision)));
  });
