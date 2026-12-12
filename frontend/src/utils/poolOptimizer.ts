
import { farmers } from "../mocks/poolData";
import type { Farmer } from "../mocks/poolData";

export interface PoolInput {
  crop: string;
  quantity: number;
  corridor: string;
  destination: string;
  capacity: number;
  demandCapacity: number;
  soloFreight: number;
  truckFreight: number;
  localFreight: number;
  localPrice: number;
  marketPrice: number;
  pickupDay: number;
}

export function optimizePool(input: PoolInput) {
  const values = [
    input.quantity,
    input.capacity,
    input.demandCapacity,
    input.soloFreight,
    input.truckFreight,
    input.localFreight,
    input.localPrice,
    input.marketPrice,
    input.pickupDay,
  ];

  if (
    values.some((v) => !Number.isFinite(v) || v < 0) ||
    input.quantity <= 0 ||
    input.localPrice <= 0 ||
    input.marketPrice <= 0
  ) {
    throw new Error("Enter valid positive quantities and prices.");
  }

  const limit = Math.min(
    input.capacity,
    input.demandCapacity
  );

  if (input.quantity > limit) {
    throw new Error(
      "Your harvest exceeds truck capacity or destination demand."
    );
  }

  // Find compatible farmers.
  const candidates = farmers.filter(
    (farmer) =>
      farmer.crop === input.crop &&
      farmer.corridor === input.corridor &&
      farmer.destination === input.destination &&
      farmer.readyDay === input.pickupDay
  );

  // Search all feasible combinations of demo farmers.
  let selected: Farmer[] = [];
  let totalQuantity = input.quantity;

  function search(
    index: number,
    group: Farmer[],
    load: number
  ) {
    if (load > limit) return;

    if (load > totalQuantity) {
      totalQuantity = load;
      selected = [...group];
    }

    if (index >= candidates.length) return;

    search(index + 1, group, load);

    search(
      index + 1,
      [...group, candidates[index]],
      load + candidates[index].quantity
    );
  }

  search(0, [], input.quantity);

  const grossRevenue =
    input.quantity * input.marketPrice;

  const soloNet =
    grossRevenue - input.soloFreight;

  const localNet =
    input.quantity * input.localPrice -
    input.localFreight;

  const pooledFreight =
    (input.quantity / totalQuantity) *
    input.truckFreight;

  const pooledNet =
    grossRevenue - pooledFreight;

  const savings =
    input.soloFreight - pooledFreight;

  const savingsPercent =
    input.soloFreight > 0
      ? (savings / input.soloFreight) * 100
      : null;

  const poolAvailable = selected.length > 0;

  const poolRecommended =
    poolAvailable &&
    pooledNet > Math.max(soloNet, localNet);

  const marketUnlocked =
    poolRecommended && soloNet <= localNet;

  return {
    selected,
    totalQuantity,
    pooledFreight,
    grossRevenue,
    soloNet,
    pooledNet,
    localNet,
    savings,
    savingsPercent,
    poolAvailable,
    poolRecommended,
    marketUnlocked,

    utilization:
      (totalQuantity / input.capacity) * 100,

    freightPerQuintal:
      input.truckFreight / totalQuantity,

    allocations: selected.map((farmer) => ({
      ...farmer,
      freight:
        (farmer.quantity / totalQuantity) *
        input.truckFreight,
    })),
  };
}
