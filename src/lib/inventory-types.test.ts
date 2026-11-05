/**
 * Schuetzt die Trennung der drei Inventare trotz gemeinsamem S-Barcode.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { getInventarLabel, isSubstanceInventory } from "./inventory-types";

test("beide S-Inventare haben eigene Labels und dieselben Typregeln", () => {
    assert.equal(getInventarLabel("CHEMIKALIEN_SAEULEN"), "Chemikalien und Säulen");
    assert.equal(getInventarLabel("SUBSTANZEN"), "RM & Substanzen");
    assert.equal(getInventarLabel("MUSTER"), "Muster");
    assert.equal(isSubstanceInventory("CHEMIKALIEN_SAEULEN"), true);
    assert.equal(isSubstanceInventory("SUBSTANZEN"), true);
    assert.equal(isSubstanceInventory("MUSTER"), false);
});
