// ADR 0053: the fixed grade list and how old free-text grades map onto it.
import { describe, expect, it } from "vitest";
import { bandOf, GRADES, gradeLabel, splitDaycare, toGrade } from "./grades";

describe("grades", () => {
  it("is the school's list, in order", () => {
    expect(GRADES).toEqual(["Daycare", "PG", "Nursery", "K1", "K2", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6 and above"]);
  });
  it("maps the old words onto it", () => {
    expect(["1", "Grade 1", "grade1", "G1", "Class 1", "std. 1"].map(toGrade)).toEqual(Array(6).fill("Grade 1"));
    expect(["Jr KG", "jr. kg", "LKG", "K1"].map(toGrade)).toEqual(Array(4).fill("K1"));
    expect(["Sr KG", "UKG", "k2"].map(toGrade)).toEqual(Array(3).fill("K2"));
    expect(["Playgroup", "PG", "play group"].map(toGrade)).toEqual(Array(3).fill("PG"));
    expect(toGrade("Daycare")).toBe("Daycare");
  });
  it("knows the ad form's own words for the grades the school doesn't run yet", () => {
    expect(["Grades 6 and above.", "_grades_6_and_above.", "Grade 6 and above", "6+"].map(toGrade)).toEqual(Array(4).fill("Grade 6 and above"));
  });
  it("groups a grade or a form's band for counting interest", () => {
    expect(["PG", "Nursery - SKG", "Daycare", "Playgroup + Daycare"].map(bandOf)).toEqual(Array(4).fill("Playgroup to K2"));
    expect(["Grades 1–5", "_grades_1–5", "Grade 3"].map(bandOf)).toEqual(Array(3).fill("Grades 1 to 5"));
    expect(["Grades 6 and above.", "_grades_6_and_above.", "Grade 6 and above", "Grade 7", "Grade 10"].map(bandOf)).toEqual(Array(5).fill("Grade 6 and above"));
    expect([null, "", "just exploring"].map(bandOf)).toEqual([null, null, null]);
  });
  it("leaves what needs a person, and what the school doesn't run", () => {
    expect(toGrade("Playgroup + Daycare")).toBeNull();
    expect(toGrade("Grade 7")).toBeNull();
    expect(toGrade("")).toBeNull();
    expect(gradeLabel("Something else")).toBe("Something else");
    expect(gradeLabel("Jr KG")).toBe("K1");
  });
});

describe("daycare beside the grade (any grade can come with it)", () => {
  it("splits a typed grade that carries daycare", () => {
    expect(splitDaycare("Playgroup + Daycare")).toEqual({ grade: "PG", daycare: true });
    expect(splitDaycare("Nursery & daycare")).toEqual({ grade: "Nursery", daycare: true });
    expect(splitDaycare("Grade 2 with Day care")).toEqual({ grade: "Grade 2", daycare: true });
    expect(splitDaycare("Daycare")).toEqual({ grade: "Daycare", daycare: false });
    expect(splitDaycare("Jr KG")).toEqual({ grade: "K1", daycare: false });
    expect(gradeLabel("Playgroup + Daycare")).toBe("PG");
  });
});
