import { useServerFn } from "@tanstack/react-start";
import { StaffAppSetup } from "@/components/shared/staff-app-setup";
import { sendSupportAppTestPush } from "@/lib/support-agent.functions";

/** Botão "App" do Atendimento: instalar no telemóvel e ligar os avisos de conversas. */
export function SupportAppSetup() {
  const sendTest = useServerFn(sendSupportAppTestPush);
  return (
    <StaffAppSetup
      app="atendimento"
      name="MM Atendimento"
      description="Recebe um aviso no telemóvel em cada conversa nova e em cada mensagem das tuas conversas."
      address="mmclub.pt/atendimento"
      sendTest={() => sendTest()}
    />
  );
}
