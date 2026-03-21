const { sendSuccess } = require("../../../utils/response");
const rbacRepository = require("../../rbac/repositories/rbacRepository");

async function listRoles(_req, res, next) {
  try {
    const roles = await rbacRepository.listActiveRoles();
    return sendSuccess(res, {
      message: "Roles retrieved",
      data: { roles },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listRoles,
};
