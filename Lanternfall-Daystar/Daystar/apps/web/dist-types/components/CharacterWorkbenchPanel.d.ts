import type { ActorSheetPublic } from '@lanternfall/contracts';
interface Props {
    readonly campaignId: string;
    readonly branchId: string;
    readonly party: readonly ActorSheetPublic[];
    readonly displayOnly: boolean;
}
export declare function CharacterWorkbenchPanel({ campaignId, branchId, party, displayOnly }: Props): import("react").JSX.Element;
export {};
//# sourceMappingURL=CharacterWorkbenchPanel.d.ts.map