// @vitest-environment jsdom
import {describe, expect, it, vi} from "vitest";
import {getExplorerTxURL} from "../../constants/chain";
import {TxStatus} from "../../hooks/useTx";
import {showLandedToast, type LandedToaster} from "./landed-toast";

vi.mock("@interchain-kit/react", () => ({useChain: () => ({address: undefined})}));

const toaster = () => ({clickableSuccess: vi.fn<LandedToaster["clickableSuccess"]>(), success: vi.fn<LandedToaster["success"]>()});

describe("showLandedToast", () => {
    it("with a hash: the usual success toast, whose button opens the transaction in the Explorer", () => {
        const toast = toaster();
        const open = vi.spyOn(window, "open").mockImplementation(() => null);
        showLandedToast(toast, "AB12");
        expect(toast.clickableSuccess).toHaveBeenCalledWith(TxStatus.Successful, expect.any(Function), "View on Explorer");
        toast.clickableSuccess.mock.calls[0][1]();
        expect(open.mock.calls[0][0]).toBe(getExplorerTxURL("AB12"));
        open.mockRestore();
    });

    it("without a hash there is nothing to open", () => {
        const toast = toaster();
        showLandedToast(toast, null);
        expect(toast.success).toHaveBeenCalledWith(TxStatus.Successful);
        expect(toast.clickableSuccess).not.toHaveBeenCalled();
    });
});
