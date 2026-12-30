import { describe, expect, it } from "vitest";
import { firstPendingLesson } from "./module-pending";

const lessons = [{ id: "a" }, { id: "b" }, { id: "c" }];

describe("firstPendingLesson", () => {
  it("devolve a aula anterior que ficou a meio", () => {
    expect(firstPendingLesson(lessons, new Set(["b", "c"]), "c")?.id).toBe("a");
  });
  it("não conta a aula aberta", () => {
    expect(firstPendingLesson(lessons, new Set(["a", "b"]), "c")).toBeNull();
  });
  it("devolve null com tudo concluído", () => {
    expect(firstPendingLesson(lessons, new Set(["a", "b", "c"]), "c")).toBeNull();
  });
});
