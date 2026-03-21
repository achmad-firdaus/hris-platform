const { sendSuccess } = require("../../../utils/response");
const divisionService = require("../services/divisionService");

async function listDivisions(req, res, next) {
  try {
    const divisions = await divisionService.listDivisions({});
    return sendSuccess(res, { message: "Divisions retrieved", data: { divisions } });
  } catch (err) {
    return next(err);
  }
}

async function createDivision(req, res, next) {
  try {
    const division = await divisionService.createDivision({
      name: req.validatedBody.name,
    });
    return sendSuccess(res, { message: "Division created", data: { division } });
  } catch (err) {
    return next(err);
  }
}

async function updateDivision(req, res, next) {
  try {
    const division = await divisionService.updateDivision({
      id: req.params.id,
      name: req.validatedBody.name,
    });
    return sendSuccess(res, { message: "Division updated", data: { division } });
  } catch (err) {
    return next(err);
  }
}

async function deleteDivision(req, res, next) {
  try {
    const result = await divisionService.deleteDivision({
      id: req.params.id,
    });
    return sendSuccess(res, { message: "Division deleted", data: result });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listDivisions,
  createDivision,
  updateDivision,
  deleteDivision,
};
