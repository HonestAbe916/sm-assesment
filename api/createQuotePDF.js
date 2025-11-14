const fs = require("fs");
const PDFDocument = require("pdfkit");

function createQuotePDF(quote, path) {
    return new Promise((resolve, reject) => {
        let doc = new PDFDocument({ size: "A4", margin: 50 });

        generateHeader(doc);
        generateCustomerInformation(doc, quote);
        generateInvoiceTable(doc, quote);
        generateFooter(doc);

        doc.end();
        const writeStream = fs.createWriteStream(path);
        doc.pipe(writeStream);

        writeStream.on('finish', () => {
            resolve();
        });

        writeStream.on('error', (err) => {
            reject(err);
        });
    });
}

function generateHeader(doc) {
    doc
        .image("assets/logo.jpg", 50, 45, { width: 50 })
        .fillColor("#444444")
        .fontSize(20)
        .text("Shipping Logistics", 110, 57)
        .fontSize(10)
        .text("Shipping Logistics", 200, 50, { align: "right" })
        .text("123 Main Street", 200, 65, { align: "right" })
        .text("New York, NY, 10025", 200, 80, { align: "right" })
        .moveDown();
}

function generateCustomerInformation(doc, details) {
    doc
        .fillColor("#444444")
        .fontSize(20)
        .text("Shipping Quote", 50, 160);

    generateHr(doc, 185);

    const customerInformationTop = 200;
    doc
        .fontSize(10)
        .text("Quote ID:", 50, customerInformationTop).font("Helvetica-Bold")
        .text(details.quote.quote_id, 150, customerInformationTop).font("Helvetica")
        .text("Quote Expires:", 50, customerInformationTop + 15)
        .text(formatDate(new Date(details.quote.valid_until)), 150, customerInformationTop + 15)
        .text("Quote Amount:", 50, customerInformationTop + 30)
        .text(
            formatCurrency(details.quote.total_cost),
            150,
            customerInformationTop + 30
        )
        .text("Origin:", 50, customerInformationTop + 45)
        .text(details.origin.city + ", " + details.origin.zip, 150, customerInformationTop + 45)

        .text("Destination:", 50, customerInformationTop + 60)
        .text(details.destination.city + ", " + details.destination.zip, 150, customerInformationTop + 60)

        .text("Weight:", 50, customerInformationTop + 75)
        .text(details.cargo.weight_lbs, 150, customerInformationTop + 75)

        .text("Pieces:", 50, customerInformationTop + 90)
        .text(details.cargo.pieces + " " + details.cargo.piece_type, 150, customerInformationTop + 90)
        .moveDown();

    generateHr(doc, 310);
}

function generateInvoiceTable(doc, invoice) {
    let i;
    const invoiceTableTop = 330;

    doc.font("Helvetica-Bold");
    generateTableRow(
        doc,
        invoiceTableTop,
        "Item",
        "Unit Cost"
    );
    generateHr(doc, invoiceTableTop + 20);
    doc.font("Helvetica");

    const breakdown = Object.keys(invoice.quote.breakdown);
    const breakdownLabels = {
        "base_rate": "Base Rate",
        "fuel_surcharge": "Fuel Surcharge",
        "liftgate_fee": "Liftgate Fee",
        "insurance": "Insurance"

    };

    for (i = 0; i < breakdown.length; i++) {
        const breakDownKey = breakdown[i];
        const cost = invoice.quote.breakdown[breakDownKey];
        const position = invoiceTableTop + (i + 1) * 30;
        generateTableRow(
            doc,
            position,
            breakdownLabels[breakDownKey],
            formatCurrency(cost)
        );

        generateHr(doc, position + 20);
    }

    const subtotalPosition = invoiceTableTop + (i + 1) * 30;
    doc.font("Helvetica-Bold");
    generateTableRow(
        doc,
        subtotalPosition,
        "Total",
        formatCurrency(invoice.quote.total_cost)
    );
    doc.font("Helvetica");
}

function generateFooter(doc) {
    doc
        .fontSize(10)
        .text(
            "Thank you for your business.",
            50,
            780,
            { align: "center", width: 500 }
        );
}

function generateTableRow(
    doc,
    y,
    item,
    lineTotal
) {
    doc
        .fontSize(10)
        .text(item, 50, y)
        .text(lineTotal, 0, y, { align: "right" });
}

function generateHr(doc, y) {
    doc
        .strokeColor("#aaaaaa")
        .lineWidth(1)
        .moveTo(50, y)
        .lineTo(550, y)
        .stroke();
}

function formatCurrency(amount) {
    return "$" + amount;
}

function formatDate(date) {
    const day = date.getDate();
    const month = date.getMonth() + 1;
    const year = date.getFullYear();

    return year + "/" + month + "/" + day;
}

module.exports = {
    createQuotePDF
};