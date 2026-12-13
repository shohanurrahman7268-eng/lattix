/** Canonical WETH9 and Uniswap V3 periphery on the three public testnets. */
export interface TestnetDex {
  weth: string;
  quoterV2: string;
  swapRouter02: string;
  usdc: string;
}

export const TESTNET_DEX: Record<string, TestnetDex> = {
  sepolia: {
    weth: "0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14",
    quoterV2: "0xEd1f6473345F45b75F8179591dd5bA1888cf2FB3",
    swapRouter02: "0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E",
    usdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
  },
  "base-sepolia": {
    weth: "0x4200000000000000000000000000000000000006",
    quoterV2: "0xC5290058841028F1614F3A6F0F5816cAd0df5E27",
    swapRouter02: "0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4",
    usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  },
  "arbitrum-sepolia": {
    weth: "0x980B62Da83eFf3D4576C647993b0c1D7faf17c73",
    quoterV2: "0x2779a0CC1c3e0E44D2542EC3e79e3864Ae93Ef0B",
    swapRouter02: "0x101F443B4d1b059569D643917553c771E1b9663E",
    usdc: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
  },
};

/** Uniswap uses address(2) to mean "keep the tokens on the router". */
export const ROUTER_ADDRESS_THIS = "0x0000000000000000000000000000000000000002";

/** Most liquid fee tiers first: 0.05%, 0.3%, 1%, 0.01%. */
export const UNISWAP_FEE_TIERS = [500, 3000, 10000, 100] as const;

export function feeTierLabel(fee: number): string {
  const percent = fee / 10_000;
  if (percent >= 1) return `${percent.toFixed(0)}%`;
  return `${percent.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}%`;
}
