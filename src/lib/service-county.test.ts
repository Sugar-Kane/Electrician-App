import test from "node:test";
import assert from "node:assert/strict";

import { readGeocodeAnswer, type GeocodePayload } from "./geocode-answer.ts";
import {
  checkServiceCounty,
  countyAreaLabel,
  countyKey,
  readServiceCounties,
} from "./service-county.ts";

// Whether an address is served decides whether a visit is booked and its
// deposit taken, or the customer is offered a callback instead.

const found = (formatted: string, city: string, county: string, zip: string): GeocodePayload => ({
  status: "OK",
  results: [
    {
      formatted_address: formatted,
      types: ["street_address"],
      geometry: { location: { lat: 33.78, lng: -117.84 } },
      address_components: [
        { long_name: city, short_name: city, types: ["locality", "political"] },
        { long_name: county, short_name: county, types: ["administrative_area_level_2", "political"] },
        { long_name: "California", short_name: "CA", types: ["administrative_area_level_1", "political"] },
        { long_name: zip, short_name: zip, types: ["postal_code"] },
      ],
    },
  ],
});

const ORANGE_COUNTY = ["Orange County"];

test("an address the map puts in Orange County is served", () => {
  const answer = readGeocodeAnswer(
    found("402 S Earlham St, Orange, CA 92869, USA", "Orange", "Orange County", "92869"),
    { savedState: "CA" },
  );
  assert.equal(answer.kind, "placed");
  if (answer.kind !== "placed") return;
  assert.equal(answer.county, "Orange County");
  assert.deepEqual(checkServiceCounty({ counties: ORANGE_COUNTY, foundCounty: answer.county }), {
    kind: "inside",
    county: "Orange County",
  });
});

test("an address in another county is not, and says which county it is in", () => {
  const answer = readGeocodeAnswer(
    found("100 Pine Ave, Long Beach, CA 90802, USA", "Long Beach", "Los Angeles County", "90802"),
    { savedState: "CA" },
  );
  assert.equal(answer.kind, "placed");
  if (answer.kind !== "placed") return;
  assert.deepEqual(checkServiceCounty({ counties: ORANGE_COUNTY, foundCounty: answer.county }), {
    kind: "outside",
    county: "Los Angeles County",
  });
});

test("a lookup that names no county never turns a customer away", () => {
  for (const foundCounty of [undefined, null, "", "   "]) {
    assert.deepEqual(checkServiceCounty({ counties: ORANGE_COUNTY, foundCounty }), { kind: "unverified" });
  }
});

test("a county saved as 'Orange' and one Google calls 'Orange County' are the same county", () => {
  assert.equal(countyKey("Orange"), countyKey("Orange County"));
  assert.equal(countyKey(" ORANGE  COUNTY "), "orange");
  assert.equal(checkServiceCounty({ counties: ["Orange"], foundCounty: "Orange County" }).kind, "inside");
  assert.equal(checkServiceCounty({ counties: ["Orange"], foundCounty: "San Bernardino County" }).kind, "outside");
});

test("the saved list is tidied: blanks, repeats and anything that is not a name are dropped", () => {
  assert.deepEqual(readServiceCounties(["Orange County", " orange ", "", 7, "Los  Angeles County"]), [
    "Orange County",
    "Los Angeles County",
  ]);
  assert.deepEqual(readServiceCounties(null), []);
});

test("the area is said the way a person would say it", () => {
  assert.equal(countyAreaLabel(["Orange County"], "California"), "Orange County, California");
  assert.equal(countyAreaLabel(["Orange"], "California"), "Orange County, California");
  assert.equal(
    countyAreaLabel(["Orange County", "Los Angeles County"], "California"),
    "Orange County and Los Angeles County, California",
  );
  assert.equal(countyAreaLabel(["Orange County"]), "Orange County");
});
