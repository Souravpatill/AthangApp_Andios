import { db } from "./client.ts";
import { deliveryZones, products } from "./schema.ts";

const THANE_ZONES = [
  { name: "Ghodbunder Road", pincode: "400607", isServiceable: true },
  { name: "Pokhran Road / Vasant Vihar", pincode: "400610", isServiceable: true },
  {
    name: "Kasarvadavali / Hiranandani Estate",
    pincode: "400615",
    isServiceable: true,
  },
] as const;

const INITIAL_PRODUCTS = [
  {
    name: "Pure A2 Milk",
    category: "milk" as const,
    unitLabel: "500ml",
    price: "60.00",
    isSubscriptionEligible: true,
    inStock: true,
  },
  {
    name: "Pure A2 Milk",
    category: "milk" as const,
    unitLabel: "1L",
    price: "115.00",
    isSubscriptionEligible: true,
    inStock: true,
  },
  {
    name: "A2 Desi Ghee",
    category: "ghee" as const,
    unitLabel: "500g",
    price: "1450.00",
    isSubscriptionEligible: false,
    inStock: true,
  },
  {
    name: "A2 Desi Ghee",
    category: "ghee" as const,
    unitLabel: "1kg",
    price: "2800.00",
    isSubscriptionEligible: false,
    inStock: true,
  },
  {
    name: "A2 White Butter",
    category: "butter" as const,
    unitLabel: "250g",
    price: "420.00",
    isSubscriptionEligible: false,
    inStock: true,
  },
  {
    name: "A2 White Butter",
    category: "butter" as const,
    unitLabel: "500g",
    price: "800.00",
    isSubscriptionEligible: false,
    inStock: true,
  },
  {
    name: "A2 White Butter",
    category: "butter" as const,
    unitLabel: "1kg",
    price: "1550.00",
    isSubscriptionEligible: false,
    inStock: true,
  },
];

async function seed() {
  console.log("Seeding Thane delivery zones...");
  await db
    .insert(deliveryZones)
    .values([...THANE_ZONES])
    .onConflictDoNothing();

  console.log("Seeding A2 dairy products...");
  await db
    .insert(products)
    .values(INITIAL_PRODUCTS)
    .onConflictDoNothing();

  console.log("Seed complete.");
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
