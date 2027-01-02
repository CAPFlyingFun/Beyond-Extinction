import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPrologueLabAccess } from "./prologueLabAccess.ts";
import { advancePrologueQuest, prologueQuestStateForResume } from "./prologueQuestFlow.ts";

test("an accepted scan and a resumed post-scan checkpoint both show granted access", () => {
  const ready = prologueQuestStateForResume("to-glass", true);
  const scanned = advancePrologueQuest(ready, { type: "USE_READER" });
  const resumed = prologueQuestStateForResume("to-sarah", true);
  for (const quest of [ready, scanned, resumed]) {
    let opened = false;
    let color = 0xff0000;
    applyPrologueLabAccess(quest, { openPermanently: () => { opened = true; } },
      { emissive: { setHex: (hex) => { color = hex; } } });
    assert.equal(opened, quest !== ready);
    assert.equal(color, quest === ready ? 0xff0000 : 0x2ad24a);
  }
});
