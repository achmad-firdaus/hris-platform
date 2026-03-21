const { AppError } = require("../../../utils/errors");
const divisionRepository = require("../repositories/divisionRepository");

function mapDbDivision(row) {
  return { id: row.id, name: row.name };
}

function isDuplicateError(err) {
  return err && err.code === "23505";
}

async function listDivisions() {
  const rows = await divisionRepository.listDivisions();
  return rows.map(mapDbDivision);
}

async function createDivision({ name }) {
  try {
    const row = await divisionRepository.createDivision({ name });
    return mapDbDivision(row);
  } catch (err) {
    if (isDuplicateError(err)) {
      throw new AppError({ message: "Duplicate division", statusCode: 409, error_code: "DUPLICATE_DIVISION" });
    }
    throw err;
  }
}

async function updateDivision({ id, name }) {
  try {
    const row = await divisionRepository.updateDivision({ id, name });
    if (!row) {
      throw new AppError({ message: "Not found", statusCode: 404, error_code: "DIVISION_NOT_FOUND" });
    }
    return mapDbDivision(row);
  } catch (err) {
    if (isDuplicateError(err)) {
      throw new AppError({ message: "Duplicate division", statusCode: 409, error_code: "DUPLICATE_DIVISION" });
    }
    throw err;
  }
}

async function deleteDivision({ id }) {
  const deletedId = await divisionRepository.softDeleteDivision({ id });
  if (!deletedId) {
    throw new AppError({ message: "Not found", statusCode: 404, error_code: "DIVISION_NOT_FOUND" });
  }
  return { id: deletedId };
}

module.exports = {
  listDivisions,
  createDivision,
  updateDivision,
  deleteDivision,
};
