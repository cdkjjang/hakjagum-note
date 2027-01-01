import { describe, expect, it } from "vitest";
import {
  BASIC_PROPERTY_DEDUCTION,
  BRACKET_RATIOS,
  CONVERSION_RATE,
  BRACKET_MEDIAN,
  MEDIAN_INCOME,
  SIBLING_DEDUCTION_PER,
  bracketCeiling,
  bracketFromIncome,
  bracketFromRatio,
  bracketGroup2027,
  groupGap,
  judgeBracket,
  type BracketInput,
} from "./bracket";

// 재산·부채가 없는 기본형. 각 테스트에서 필요한 값만 덮어쓴다.
function base(over: Partial<BracketInput> = {}): BracketInput {
  return {
    monthlyIncome: 3_000_000,
    generalProperty: 0,
    financialProperty: 0,
    carValue: 0,
    debt: 0,
    siblings: 2,
    unmarried: true,
    ...over,
  };
}

// ─────────────────────────────────────────────────────────────
// 고시값 고정 테스트 — 값 자체를 리터럴로 박는다.
// 다른 테스트는 상수를 기호로 참조하므로 값이 1년 낡아도 전부 통과한다.
// 고시가 바뀌면 여기가 먼저 깨져서, 조용히 낡는 대신 눈에 띈다.
// ─────────────────────────────────────────────────────────────
describe("고시값 고정 (2027년)", () => {
  it("기준 중위소득 — 2026. 7. 28. 중앙생활보장위원회 의결", () => {
    expect(MEDIAN_INCOME[1]).toBe(2_736_042);
    expect(MEDIAN_INCOME[2]).toBe(4_480_645);
    expect(MEDIAN_INCOME[3]).toBe(5_718_091);
    expect(MEDIAN_INCOME[4]).toBe(6_929_885);
    expect(MEDIAN_INCOME[5]).toBe(8_063_019);
    expect(MEDIAN_INCOME[6]).toBe(9_129_201);
  });

  it("기본재산액 공제는 전국 단일 6,900만원", () => {
    expect(BASIC_PROPERTY_DEDUCTION).toBe(69_000_000);
  });

  it("월 소득환산율 — 일반·자동차 4.17%/3, 금융 6.26%/3", () => {
    expect(CONVERSION_RATE.general).toBeCloseTo(0.0139, 10);
    expect(CONVERSION_RATE.car).toBeCloseTo(0.0139, 10);
    expect(CONVERSION_RATE.financial).toBeCloseTo(0.0626 / 3, 10);
  });

  it("형제·자매 공제는 1명당 40만원", () => {
    expect(SIBLING_DEDUCTION_PER).toBe(400_000);
  });

  it("구간 경계는 중위소득 30/50/70/90/100/130/150/200/300%", () => {
    expect([...BRACKET_RATIOS]).toEqual([
      30, 50, 70, 90, 100, 130, 150, 200, 300,
    ]);
  });
});

describe("구간 경계의 기준 중위소득", () => {
  // 재단 경곗값 공시는 4인 가구 기준 한 줄뿐이고, 가족수에 영향을 받지 않는다.
  it("가구원 수와 관계없이 4인 가구 값 하나를 쓴다", () => {
    expect(BRACKET_MEDIAN).toBe(6_929_885);
    expect(judgeBracket(base()).medianIncome).toBe(6_929_885);
  });

  // 재단 「2027년 학자금 지원구간 경곗값」 표(가·나·다·라)와 원 단위까지 맞춘다.
  it("경곗값이 재단 공시표와 같다", () => {
    expect([3, 6, 8, 9].map(bracketCeiling)).toEqual([
      4_850_920, 9_008_851, 13_859_770, 20_789_655,
    ]);
  });

  it("경곗값과 같은 금액은 그 구간, 1원 넘으면 다음 구간", () => {
    expect(bracketFromIncome(4_850_920)).toBe(3);
    expect(bracketFromIncome(4_850_921)).toBe(4);
    expect(bracketFromIncome(20_789_655)).toBe(9);
    expect(bracketFromIncome(20_789_656)).toBe(10);
  });

  it("가족 규모는 형제·자매 공제로만 반영된다", () => {
    const r = judgeBracket(base({ monthlyIncome: 2_000_000, siblings: 4 }));
    expect(r.siblingDeduction).toBe(800_000);
    expect(r.bracket).toBe(1);
  });
});

describe("2027년 1학기 구간 개편 (가~마)", () => {
  it("1~3 가, 4~6 나, 7~8 다, 9 라, 10 마", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(bracketGroup2027).join("")).toBe(
      "가가가나나나다다라마",
    );
  });

  it("경계까지 남은 금액은 지원액이 바뀌는 가~마 경계로 잰다", () => {
    expect(groupGap(3_000_000)).toEqual({ group: "가", next: "나", room: 1_850_920, prev: null, over: 0 });
    expect(groupGap(5_515_900)).toEqual({ group: "나", next: "다", room: 3_492_951, prev: "가", over: 664_980 });
    expect(groupGap(30_000_000).next).toBeNull();
  });
});

describe("구간 판정", () => {
  it("경계값은 그 구간에 포함된다", () => {
    expect(bracketFromRatio(30)).toBe(1);
    expect(bracketFromRatio(30.01)).toBe(2);
    expect(bracketFromRatio(300)).toBe(9);
    expect(bracketFromRatio(300.01)).toBe(10);
  });

  it("4인 가구 월 300만원, 재산 없음 → 2구간", () => {
    const r = judgeBracket(base());
    expect(r.recognizedIncome).toBe(3_000_000);
    expect(r.ratio).toBeCloseTo(43.29, 1);
    expect(r.bracket).toBe(2);
    expect(r.supported).toBe(true);
  });

  // 이 노트의 핵심 논지 — 소득이 같아도 재산이 있으면 구간이 올라간다.
  it("같은 소득인데 일반재산 2억 5천만원이 있으면 2구간(가) → 4구간(나)", () => {
    const r = judgeBracket(base({ generalProperty: 250_000_000 }));
    // (2억 5,000만 − 6,900만) × 0.0139 = 2,515,900원
    expect(r.propertyConverted).toBe(2_515_900);
    expect(r.recognizedIncome).toBe(5_515_900);
    expect(r.bracket).toBe(4);
  });

  it("재산이 기본재산액 이하면 소득환산액이 0이다", () => {
    const r = judgeBracket(base({ generalProperty: 69_000_000 }));
    expect(r.propertyConverted).toBe(0);
    expect(r.bracket).toBe(2);
  });

  it("금융재산은 환산율이 높아 같은 금액이라도 더 크게 잡힌다", () => {
    const general = judgeBracket(base({ generalProperty: 169_000_000 }));
    const financial = judgeBracket(base({ financialProperty: 169_000_000 }));
    expect(financial.propertyConverted).toBeGreaterThan(
      general.propertyConverted,
    );
    // 1억 × 0.0139 = 1,390,000 vs 1억 × 0.0626/3 = 2,086,667
    expect(general.propertyConverted).toBe(1_390_000);
    expect(financial.propertyConverted).toBe(2_086_667);
  });

  it("자동차는 기본재산액 공제를 받지 못한다", () => {
    const r = judgeBracket(base({ carValue: 20_000_000 }));
    expect(r.breakdown.carConverted).toBe(278_000); // 2,000만 × 0.0139
    expect(r.propertyConverted).toBe(278_000);
  });

  it("부채는 일반재산에서 먼저 빼고 남으면 금융재산에서 뺀다", () => {
    const r = judgeBracket(
      base({
        generalProperty: 50_000_000,
        financialProperty: 100_000_000,
        debt: 30_000_000,
      }),
    );
    // 차감액 = 부채 3,000만 + 기본재산액 6,900만 = 9,900만
    // 일반재산 5,000만이 먼저 소진되고, 잔여 4,900만이 금융재산에서 빠진다
    expect(r.breakdown.generalAfterDeduction).toBe(0);
    expect(r.breakdown.financialAfterDeduction).toBe(51_000_000);
  });

  it("형제·자매 3명 이상 미혼이면 공제가 붙는다", () => {
    const three = judgeBracket(base({ siblings: 3 }));
    expect(three.siblingDeduction).toBe(400_000);
    expect(three.recognizedIncome).toBe(2_600_000);

    const two = judgeBracket(base({ siblings: 2 }));
    expect(two.siblingDeduction).toBe(0);
  });

  it("기혼이면 형제·자매 공제를 받지 못한다", () => {
    const r = judgeBracket(base({ siblings: 4, unmarried: false }));
    expect(r.siblingDeduction).toBe(0);
  });

  it("중위소득 300%를 넘으면 10구간이라 국가장학금 대상이 아니다", () => {
    const r = judgeBracket(base({ monthlyIncome: 21_000_000 }));
    expect(r.bracket).toBe(10);
    expect(r.supported).toBe(false);
    expect(r.roomToUpperBracket).toBe(0);
  });

  it("한 구간 아래로 가려면 얼마를 줄여야 하는지 알려준다", () => {
    const r = judgeBracket(base());
    // 2구간이므로 1구간 상한(중위 30% = 2,078,966)까지의 차이
    expect(r.gapToLowerBracket).toBe(3_000_000 - 2_078_966);
    expect(r.roomToUpperBracket).toBe(
      3_464_943 - 3_000_000,
    );
  });

  it("1구간은 더 내려갈 곳이 없다", () => {
    const r = judgeBracket(base({ monthlyIncome: 1_000_000 }));
    expect(r.bracket).toBe(1);
    expect(r.gapToLowerBracket).toBe(0);
  });

  it("음수 입력은 0으로 처리한다", () => {
    const r = judgeBracket(
      base({ monthlyIncome: -100, generalProperty: -500, debt: -1 }),
    );
    expect(r.recognizedIncome).toBe(0);
    expect(r.bracket).toBe(1);
  });
});
