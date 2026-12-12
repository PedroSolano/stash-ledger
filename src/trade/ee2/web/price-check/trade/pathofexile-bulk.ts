// Adapted from Exiled Exchange 2 (MIT, see ../../../LICENSE): renderer/src/web/price-check/trade/pathofexile-bulk.ts.
// Requests go through Exile's Companion's backend (see ./common.ts), without the upstream cache,
// client-side rate limiter and price normalization.
import {
  TradeResponse,
  Account,
  relativeDate,
  tradeTag,
  tradeTransport,
} from "./common";
import { ItemFilters } from "../filters/interfaces";
import { ParsedItem } from "@ee2/parser";

interface TradeRequest {
  engine: "new";
  query: {
    status: { option: "online" | "onlineleague" | "any" };
    have: string[];
    want: string[];
    minimum?: number;
    fulfillable?: null;
  };
  sort: { have: "asc" };
}

interface SearchResult {
  id: string;
  result: Record<string, FetchResult>;
  total: number;
}

interface FetchResult {
  id: string;
  listing: {
    indexed: string;
    offers: Array<{
      exchange: {
        currency: string;
        amount: number;
      };
      item: {
        amount: number;
        stock: number;
      };
    }>;
    account: Account;
  };
}

export interface PricingResult {
  id: string;
  relativeDate: string;
  exchangeAmount: number;
  itemAmount: number;
  stock: number;
  accountStatus: "offline" | "online" | "afk";
  isMine: boolean;
  accountName: string;
  ign: string;
}

async function requestTradeResultList(
  body: TradeRequest,
  leagueId: string,
): Promise<SearchResult> {
  const data = (await tradeTransport().exchange(
    leagueId,
    body,
  )) as TradeResponse<SearchResult>;
  if (data.error) throw new Error(data.error.message);
  return data;
}

function toPricingResult(
  result: FetchResult,
  opts: { accountName: string },
  offer: number,
): PricingResult {
  return {
    id: result.id,
    relativeDate: relativeDate(result.listing.indexed),
    exchangeAmount: result.listing.offers[offer].exchange.amount,
    itemAmount: result.listing.offers[offer].item.amount,
    stock: result.listing.offers[offer].item.stock,
    isMine: result.listing.account.name === opts.accountName,
    ign: result.listing.account.lastCharacterName,
    accountName: result.listing.account.name,
    accountStatus: result.listing.account.online
      ? result.listing.account.online.status === "afk"
        ? "afk"
        : "online"
      : "offline",
  };
}

export interface BulkSearch {
  queryId: string;
  haveTag: string;
  total: number;
  listed: PricingResult[];
}

export function createTradeRequest(
  filters: ItemFilters,
  item: ParsedItem,
  have: string[],
): TradeRequest {
  if (
    filters.trade.listingType === "securable" ||
    filters.trade.listingType === "available"
  ) {
    console.error(
      "securable and available are not supported for bulk, you shouldn't ever see this",
    );
    filters.trade.listingType = "online";
  }
  return {
    engine: "new",
    query: {
      have,
      want: [tradeTag(item)!],
      status: {
        option: filters.trade.listingType,
      },
      minimum:
        filters.stackSize && !filters.stackSize.disabled
          ? filters.stackSize.value
          : undefined,
      // fulfillable: null
    },
    sort: { have: "asc" },
  };
}

const SHOW_RESULTS = 8;
const API_FETCH_LIMIT = 100;

export async function execBulkSearch(
  item: ParsedItem,
  filters: ItemFilters,
  have: string[],
  opts: { accountName: string },
): Promise<Array<BulkSearch | null>> {
  const query = await requestTradeResultList(
    createTradeRequest(filters, item, have),
    filters.trade.league,
  );

  const offer = 0;
  const results = Object.values(query.result).filter(
    (result) => result.listing.offers.length === 1,
  );

  const resultByHave = have.map((tradeTag) => {
    const resultsTag = results.filter(
      (result) => result.listing.offers[offer].exchange.currency === tradeTag,
    );

    const loadedOnDemand =
      tradeTag === "exalted" &&
      resultsTag.length < SHOW_RESULTS &&
      query.total > API_FETCH_LIMIT;
    if (loadedOnDemand) return null;

    const listed = resultsTag
      .sort(
        (a, b) =>
          a.listing.offers[offer].exchange.amount /
            a.listing.offers[offer].item.amount -
          b.listing.offers[offer].exchange.amount /
            b.listing.offers[offer].item.amount,
      )
      .slice(0, SHOW_RESULTS)
      .map((result) => toPricingResult(result, opts, offer));

    const chaosIsLoaded =
      tradeTag === "divine" &&
      resultsTag.length < results.length &&
      (results.length - resultsTag.length >= SHOW_RESULTS ||
        query.total <= API_FETCH_LIMIT);

    return {
      queryId: query.id,
      haveTag: tradeTag,
      // this is a best guess when making request with multiple `have` currencies
      total: chaosIsLoaded
        ? resultsTag.length
        : query.total - (results.length - resultsTag.length),
      listed,
    };
  });

  return resultByHave;
}
