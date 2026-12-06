import { describe, expect, it } from "vitest";
import { pushAppForPath } from "./push-apps";

describe("pushAppForPath", () => {
  it("separa as três apps pelo caminho", () => {
    expect(pushAppForPath("/comercial")).toBe("comercial");
    expect(pushAppForPath("/comercial/transacoes")).toBe("comercial");
    expect(pushAppForPath("/comercial-login")).toBe("comercial");
    expect(pushAppForPath("/atendimento")).toBe("atendimento");
    expect(pushAppForPath("/atendimento-login")).toBe("atendimento");
    expect(pushAppForPath("/dashboard")).toBe("member");
    expect(pushAppForPath("/")).toBe("member");
    expect(pushAppForPath(undefined)).toBe("member");
  });
});
