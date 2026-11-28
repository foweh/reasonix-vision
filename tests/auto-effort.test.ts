import { describe, expect, it } from "vitest";
import { autoEffortEnabled, classifyEffort, thinkingForEffort } from "../src/loop/auto-effort.js";

describe("classifyEffort", () => {
  it("closes thinking for greetings and one-line questions", () => {
    for (const t of ["你好", "在吗", "谢谢", "今天几号？", "帮我翻译一下 hello"]) {
      expect(classifyEffort(t)).toBe("off");
    }
  });

  it("keeps cheap thinking for code, errors and long tasks", () => {
    const cases = [
      "帮我修一下 TypeError: x is not a function",
      "把 src/loop.ts 里的重试逻辑重构一下",
      "```ts\nconst a = 1\n```",
      "git rebase 冲突了怎么办",
    ];
    for (const t of cases) expect(classifyEffort(t)).toBe("low");
    expect(classifyEffort("a".repeat(200))).toBe("low");
    expect(classifyEffort("第一行\n第二行\n第三行")).toBe("low");
  });

  it("empty input is off", () => {
    expect(classifyEffort("   ")).toBe("off");
  });
});

describe("thinkingForEffort", () => {
  it("简单聊天关闭思考且不发 reasoning_effort", () => {
    expect(thinkingForEffort("off")).toEqual({ thinking: "disabled" });
  });
  it("代码与长任务只开 low 思考，不给 medium/high", () => {
    expect(thinkingForEffort("low")).toEqual({ thinking: "enabled", reasoningEffort: "low" });
  });
});

describe("autoEffortEnabled", () => {
  it("honours the kill switch", () => {
    expect(autoEffortEnabled({ REASONIX_AUTO_EFFORT: "0" } as NodeJS.ProcessEnv)).toBe(false);
    expect(autoEffortEnabled({} as NodeJS.ProcessEnv)).toBe(true);
    expect(autoEffortEnabled({ VITEST: "1" } as NodeJS.ProcessEnv)).toBe(false);
    expect(autoEffortEnabled({ VITEST: "1", REASONIX_AUTO_EFFORT: "1" } as NodeJS.ProcessEnv)).toBe(
      true,
    );
  });
});
