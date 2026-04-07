require("dotenv").config();
const dns = require("dns");
// Use public DNS so Atlas SRV (_mongodb._tcp.*.mongodb.net) can be resolved
dns.setServers(["8.8.8.8", "1.1.1.1"]);
// const {
//   resume,
//   selfDescription,
//   jobDescription,
// } = require("./src/services/temp");
// const generateInterviewReport = require("./src/services/ai.service");

const app = require("./src/app");
const connectToDB = require("./src/config/database");

connectToDB();
// generateInterviewReport({
//   resume,
//   selfDescription,
//   jobDescription,
// });

app.get("/", (req, res) => {
  res.send("Server is running...");
});

app.listen(3000, () => {
  console.log("Server is running on port 3000...");
});
