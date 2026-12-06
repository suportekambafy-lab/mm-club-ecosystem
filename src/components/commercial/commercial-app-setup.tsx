import { useServerFn } from "@tanstack/react-start";
import { StaffAppSetup } from "@/components/shared/staff-app-setup";
import { sendCommercialTestPush } from "@/lib/commercial/staff-push.functions";

/** Botão "App" do Comercial: instalar no telemóvel e ligar os avisos de vendas e leads. */
export function CommercialAppSetup() {
  const sendTest = useServerFn(sendCommercialTestPush);
  return (
    <StaffAppSetup
      app="comercial"
      name="MM Comercial"
      description="Recebe um aviso no telemóvel em cada venda e em cada lead nova."
      address="mmclub.pt/comercial"
      sendTest={() => sendTest()}
    />
  );
}
