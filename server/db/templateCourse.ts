/**
 * A new course in the saved format (version 2): Homework 50%, Midterm 25%, Final 25%, aiming for 90%.
 * Matches newCourse() in the client's lib/templateCourse.ts.
 */
function templateItem(name: string, weight: number) {
  return { kind: "item", name, weight, isBonus: false, earned: null, possible: 100 };
}

const templateCourse = {
  version: 2,
  root: {
    kind: "group",
    name: "Root",
    weight: 100,
    isBonus: false,
    weightMode: "custom",
    dropCount: 0,
    capped: false,
    children: [templateItem("Homework", 50), templateItem("Midterm", 25), templateItem("Final", 25)],
  },
  target: 90,
  whatIf: { xAxis: null, yAxis: null, sliders: {} },
};

export default templateCourse;
