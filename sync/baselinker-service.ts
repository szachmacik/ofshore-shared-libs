/**
 * BaseLinker API Service
 * Integration for physical products from external wholesalers and publishers.
 */

const BASELINKER_API_URL = "https://api.baselinker.com/connector.php";


interface BaseLinkerResponse<T> {
    status: "SUCCESS" | "ERROR";
    error_code?: string;
    error_message?: string;
    [key: string]: any;
}

export async function callBaseLinkerApi<T>(method: string, parameters: object = {}): Promise<T> {
    const token = process.env.BASELINKER_TOKEN;
    if (!token) throw new Error("BASELINKER_TOKEN is not configured");
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,99}$/.test(method)) throw new Error("Invalid BaseLinker method");

    const body = new URLSearchParams();
    body.append("method", method);
    body.append("parameters", JSON.stringify(parameters));

    try {
        const response = await fetch(BASELINKER_API_URL, {
            method: "POST",
            headers: {
                "X-BLToken": token,
                "Content-Type": "application/x-www-form-urlencoded",
            },
            body: body.toString(),
        });

        if (!response.ok) throw new Error(`BaseLinker HTTP error: ${response.status}`);
        const data: BaseLinkerResponse<T> = await response.json();
        if (data.status !== "SUCCESS") throw new Error(`BaseLinker API error: ${data.error_code ?? "UNKNOWN"}`);
        return data as T;
    } catch (error) {
        throw error;
    }
}

/**
 * Fetch a list of products from specific wholesaler/inventory.
 */
export async function getWholesalerProducts(inventoryId: string = "default") {
    return callBaseLinkerApi("getInventoryProductsList", {
        inventory_id: inventoryId,
    });
}

/**
 * Fetch detailed data for a specific product.
 */
export async function getProductDetails(productId: string) {
    return callBaseLinkerApi("getInventoryProductsData", {
        inventory_id: "default",
        products: [productId],
    });
}
