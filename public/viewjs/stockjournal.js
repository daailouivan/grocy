var stockJournalTable = $('#stock-journal-table').DataTable({
	'order': [[3, 'desc']],
	'columnDefs': [
		{ 'orderable': false, 'targets': 0 },
		{ 'searchable': false, "targets": 0 }
	].concat($.fn.dataTable.defaults.columnDefs)
});
$('#stock-journal-table tbody').removeClass("d-none");
stockJournalTable.columns.adjust().draw();

$("#product-filter").on("change", function ()
{
	var value = $(this).val();
	if (value === "all")
	{
		RemoveUriParam("product");
	}
	else
	{
		UpdateUriParam("product", value);
	}

	window.location.reload();
});

$("#transaction-type-filter").on("change", function ()
{
	var value = $(this).val();
	var text = $("#transaction-type-filter option:selected").text();
	if (value === "all")
	{
		text = "";
	}

	stockJournalTable.column(stockJournalTable.colReorder.transpose(4)).search(text.accentNeutralise()).draw();
});

$("#location-filter").on("change", function ()
{
	var value = $(this).val();
	var text = $("#location-filter option:selected").text();
	if (value === "all")
	{
		text = "";
	}

	stockJournalTable.column(stockJournalTable.colReorder.transpose(5)).search(text.accentNeutralise()).draw();
});

$("#user-filter").on("change", function ()
{
	var value = $(this).val();
	var text = $("#user-filter option:selected").text();
	if (value === "all")
	{
		text = "";
	}

	stockJournalTable.column(stockJournalTable.colReorder.transpose(6)).search(text.accentNeutralise()).draw();
});

$("#daterange-filter").on("change", function ()
{
	UpdateUriParam("months", $(this).val());
	window.location.reload();
});

$("#search").on("keyup", Delay(function ()
{
	var value = $(this).val();
	if (value === "all")
	{
		value = "";
	}

	stockJournalTable.search(value.accentNeutralise()).draw();
}, Grocy.FormFocusDelay));

$("#clear-filter-button").on("click", function ()
{
	$("#search").val("");
	$("#transaction-type-filter").val("all");
	$("#location-filter").val("all");
	$("#user-filter").val("all");
	$("#daterange-filter").val("6");
	RemoveUriParam("months");

	if (GetUriParam("embedded") === undefined)
	{
		RemoveUriParam("product");
		$("#product-filter").val("all");
	}

	window.location.reload();
});

if (typeof GetUriParam("product") !== "undefined")
{
	$("#product-filter").val(GetUriParam("product"));
}

if (typeof GetUriParam("months") !== "undefined")
{
	$("#daterange-filter").val(GetUriParam("months"));
}

$(document).on('click', '.undo-stock-booking-button', function (e)
{
	e.preventDefault();

	var bookingId = $(e.currentTarget).attr('data-booking-id');
	var correlationId = $("#stock-booking-" + bookingId + "-row").attr("data-correlation-id");

	var correspondingBookingsRoot = $("#stock-booking-" + bookingId + "-row");
	if (correlationId)
	{
		correspondingBookingsRoot = $(".stock-booking-correlation-" + correlationId);
	}

	Grocy.Api.Post('stock/bookings/' + bookingId.toString() + '/undo', {},
		function (result)
		{
			correspondingBookingsRoot.addClass("text-muted");
			correspondingBookingsRoot.find("span.name-anchor").addClass("text-strike-through").after("<br>" + __t("Undone on") + " " + moment().format("YYYY-MM-DD HH:mm:ss") + " <time class='timeago timeago-contextual' datetime='" + moment().format("YYYY-MM-DD HH:mm:ss") + "'></time>");
			correspondingBookingsRoot.find(".undo-stock-booking-button").addClass("disabled");
			RefreshContextualTimeago("#stock-booking-" + bookingId + "-row");
			toastr.success(__t("Booking successfully undone"));
		},
		function (xhr)
		{
			console.error(xhr);
			toastr.error(__t(JSON.parse(xhr.response).error_message));
		}
	);
});

$(document).on('click', '.delete-stock-booking-button', function (e)
{
	e.preventDefault();

	var button = $(e.currentTarget);
	if (button.hasClass("disabled"))
	{
		return;
	}

	var bookingId = button.attr('data-booking-id');

	bootbox.confirm({
		message: __t('Are you sure you want to delete this stock journal entry? If it is not undone yet, it will be undone first, so stock stays consistent. Correlated entries (for example both sides of a transfer) are deleted together.'),
		closeButton: false,
		buttons: {
			confirm: {
				label: __t('Yes'),
				className: 'btn-success'
			},
			cancel: {
				label: __t('No'),
				className: 'btn-danger'
			}
		},
		callback: function (result)
		{
			if (result === true)
			{
				Grocy.Api.Delete('stock/bookings/' + bookingId.toString(), {},
					function (result)
					{
						toastr.success(__t("Journal entry successfully deleted"));
						window.location.reload();
					},
					function (xhr)
					{
						console.error(xhr);
						toastr.error(__t(JSON.parse(xhr.response).error_message));
					}
				);
			}
		}
	});
});

$(document).on('click', '.product-grocycode-label-print', function (e)
{
	e.preventDefault();

	var productId = $(e.currentTarget).attr('data-product-id');
	Grocy.Api.Get('stock/products/' + productId + '/printlabel', function (labelData)
	{
		if (Grocy.Webhooks.labelprinter !== undefined)
		{
			Grocy.FrontendHelpers.RunWebhook(Grocy.Webhooks.labelprinter, labelData);
		}
	});
});
