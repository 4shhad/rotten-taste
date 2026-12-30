import { scan } from "./exports";
self.onmessage = async ({ data }) => {
	try {
		self.postMessage({ scan: await scan(data.files, data.today) });
	} catch (error) {
		self.postMessage({ error: String(error) });
	}
};
