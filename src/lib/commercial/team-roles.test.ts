import { describe, expect, it } from "vitest";
import { commercialBaseRole, isManagerOnly, shownTeamRoles, teamRoleLabel, validTeamRoles } from "./team-roles";

describe("cargos da equipa comercial", () => {
  it("gestor sozinho entra com o acesso de closer", () => {
    expect(commercialBaseRole(["gestor"])).toBe("closer");
    expect(isManagerOnly(["gestor"])).toBe(true);
  });
  it("gestor com SDR ou Closer usa o que foi escolhido", () => {
    expect(commercialBaseRole(["gestor", "sdr"])).toBe("sdr");
    expect(commercialBaseRole(["closer", "gestor"])).toBe("closer");
    expect(isManagerOnly(["gestor", "sdr"])).toBe(false);
  });
  it("só atendente não recebe acesso comercial", () => {
    expect(commercialBaseRole(["atendente"])).toBe("none");
  });
  it("mostra o gestor primeiro e esconde o closer implícito", () => {
    expect(shownTeamRoles(["closer"], { is: true, solo: true })).toEqual(["gestor"]);
    expect(shownTeamRoles(["closer", "atendente"], { is: true, solo: true })).toEqual(["gestor", "atendente"]);
    expect(shownTeamRoles(["sdr"], { is: true, solo: false })).toEqual(["gestor", "sdr"]);
    expect(shownTeamRoles(["closer"], { is: false, solo: false })).toEqual(["closer"]);
    expect(teamRoleLabel(["closer", "gestor"])).toBe("Gestor comercial · Closer");
    expect(teamRoleLabel(["gestor"])).toBe("Gestor comercial");
  });
  it("SDR e Closer continuam a não ir juntos", () => {
    expect(validTeamRoles(["sdr", "closer"])).toBe(false);
    expect(validTeamRoles(["gestor"])).toBe(true);
    expect(validTeamRoles([])).toBe(false);
  });
  it("sócio é um título com acesso total, como o gestor", () => {
    expect(commercialBaseRole(["socio"])).toBe("closer");
    expect(isManagerOnly(["socio"])).toBe(true);
    expect(shownTeamRoles(["closer"], { is: true, solo: true, partner: true })).toEqual(["socio"]);
    expect(teamRoleLabel(["socio"])).toBe("Sócio");
    expect(validTeamRoles(["gestor", "socio"])).toBe(false);
  });
  it("Webinar é um título à parte: junta-se a outro cargo e não mexe no acesso do Comercial", () => {
    expect(validTeamRoles(["webinar"])).toBe(false);
    expect(validTeamRoles(["atendente", "webinar"])).toBe(true);
    expect(commercialBaseRole(["atendente", "webinar"])).toBe("none");
    expect(shownTeamRoles(["atendente"], { is: false, solo: false, webinar: true })).toEqual(["atendente", "webinar"]);
    expect(shownTeamRoles(["closer"], { is: true, solo: true, webinar: true })).toEqual(["gestor", "webinar"]);
    expect(teamRoleLabel(["webinar", "atendente"])).toBe("Atendente · Webinar");
  });
});
