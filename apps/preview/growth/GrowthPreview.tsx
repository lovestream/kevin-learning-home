import Garden from "./Garden.tsx";
import { BankDemo } from "./Bank.tsx";
export default function GrowthPreview() {
  return (
    <>
      <BankDemo />
      <Garden bankDemo />
    </>
  );
}
