import { expect, it } from "vitest";
import { loginErrorMessage } from "./login-error";

it("conta bloqueada não aparece como palavra-passe errada", () => {
  expect(loginErrorMessage({ code: "user_banned", message: "User is banned" })).toMatch(/bloqueada/);
});
it("distingue email por confirmar, limite e credenciais erradas", () => {
  expect(loginErrorMessage({ code: "email_not_confirmed", message: "Email not confirmed" })).toMatch(/confirmar/);
  expect(loginErrorMessage({ status: 429, message: "Request rate limit reached" })).toMatch(/Muitas/);
  expect(loginErrorMessage({ code: "invalid_credentials", message: "Invalid login credentials" })).toMatch(/incorretos/);
  expect(loginErrorMessage(null)).toMatch(/Não foi possível/);
});
