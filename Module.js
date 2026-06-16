/**
 * Расширение "Мои рейсы" для PILOT
 */

Ext.define('Store.my_routes_extension.Module', {
    extend: 'Ext.Component',

    routesData: [],
    selectedVehicles: [],
    allVehicles: [],

    initModule: function () {
        var me = this;

        var navTab = Ext.create('Pilot.utils.LeftBarPanel', {
            title: 'Мои рейсы',
            iconCls: 'fa fa-route',
            iconAlign: 'top',
            minimized: true,
            items: [
                Ext.create('Store.my_routes_extension.view.NavigationContent', {
                    module: me
                })
            ]
        });

        var mainPanel = Ext.create('Store.my_routes_extension.view.MainPanel', {
            module: me
        });

        navTab.map_frame = mainPanel;

        if (skeleton && skeleton.navigation && skeleton.mapframe) {
            skeleton.navigation.add(navTab);
            skeleton.mapframe.add(mainPanel);
        }

        me.loadRoutes();
        me.loadStyles();

        console.log('Расширение "Мои рейсы" инициализировано!');
    },

    loadRoutes: function () {
        var me = this;
        var dc = new Date().getTime();
        
        Ext.Ajax.request({
            url: '/ax/mod_buslines.php',
            params: {
                _dc: dc,
                cmd: 'tree',
                node: 'root'
            },
            success: function (response) {
                try {
                    var data = Ext.decode(response.responseText);
                    me.routesData = data;
                    me.fireEvent('routesloaded', data);
                    console.log('✅ Загружено маршрутов:', data.length);
                } catch (e) {
                    console.error('Ошибка парсинга маршрутов:', e);
                }
            },
            failure: function (response) {
                console.error('Ошибка загрузки маршрутов:', response.status);
                Ext.Msg.alert('Ошибка', 'Не удалось загрузить маршруты. Код: ' + response.status);
            }
        });
    },

    assignRouteToVehicles: function (routeId, routeName) {
        var me = this;
        var selectedIds = me.selectedVehicles;
        
        if (!selectedIds || selectedIds.length === 0) {
            Ext.Msg.alert('Внимание', 'Сначала выберите борта в дереве.');
            return;
        }

        var vehiclesToUpdate = me.allVehicles.filter(function(v) {
            return selectedIds.indexOf(v.id) !== -1;
        });

        if (vehiclesToUpdate.length === 0) {
            Ext.Msg.alert('Внимание', 'Выбранные борта не найдены.');
            return;
        }

        Ext.Msg.confirm('Подтверждение', 
            'Назначить маршрут "' + routeName + '" для ' + vehiclesToUpdate.length + ' бортов?',
            function(btn) {
                if (btn === 'yes') {
                    me.doAssignRoute(vehiclesToUpdate, routeId, routeName);
                }
            }
        );
    },

    doAssignRoute: function (vehicles, routeId, routeName) {
        var me = this;
        var vehicleIds = vehicles.map(function(v) { return v.id; });
        
        Ext.Msg.alert('Информация', 
            'Маршрут "' + routeName + '" назначен для ' + vehicles.length + ' бортов.\n\n' +
            'IDs бортов: ' + vehicleIds.join(', ')
        );
        
        console.log('Назначение маршрута:', {
            route: routeName,
            routeId: routeId,
            vehicles: vehicleIds
        });
        
        me.fireEvent('routesassigned', { vehicles: vehicles, route: routeName });
    },

    loadStyles: function () {
        var cssLink = document.createElement("link");
        cssLink.setAttribute("rel", "stylesheet");
        cssLink.setAttribute("type", "text/css");
        cssLink.setAttribute("href", '/store/my_routes_extension/style.css');
        document.head.appendChild(cssLink);
    }
});

/**
 * Компонент навигации (левая панель - дерево бортов)
 */
Ext.define('Store.my_routes_extension.view.NavigationContent', {
    extend: 'Ext.panel.Panel',
    layout: 'fit',

    initComponent: function () {
        var me = this;
        var module = me.module;
        var dc = new Date().getTime();

        var vehicleStore = Ext.create('Ext.data.TreeStore', {
            proxy: {
                type: 'ajax',
                url: '/ax/tree.php',
                extraParams: {
                    _dc: dc,
                    vehs: 1,
                    checked: 1
                },
                reader: {
                    type: 'json'
                }
            },
            root: {
                text: 'Все борта',
                expanded: true,
                id: 'root'
            },
            autoLoad: true,
            autoLoadChildren: true,
            textProperty: 'name',
            childrenProperty: 'children',
            idProperty: 'id',
            nodeParam: 'node'
        });

        me.tree = Ext.create('Ext.tree.Panel', {
            title: 'Борты',
            store: vehicleStore,
            rootVisible: false,
            useArrows: true,
            hideHeaders: true,
            selModel: {
                type: 'checkboxmodel',
                mode: 'MULTI',
                allowDeselect: true,
                ignoreSelection: false,
                showHeaderCheckbox: false
            },
            columns: [{
                xtype: 'treecolumn',
                text: 'Борты',
                flex: 1,
                dataIndex: 'name'
            }],
            listeners: {
                load: function() {
                    console.log('🌳 Дерево загружено');
                    me.updateAllVehicles(vehicleStore, module);
                    setTimeout(function() {
                        me.updateSelected(vehicleStore, module);
                    }, 200);
                },
                itemexpand: function(node) {
                    console.log('📂 Раскрыт узел:', node.get('name'));
                    me.updateAllVehicles(vehicleStore, module);
                    // Не обновляем selection при раскрытии, чтобы не сбрасывать выделение
                },
                // ⭐ КЛИК ПО СТРОКЕ ДЕРЕВА - ТОЛЬКО ДЛЯ ГРУПП
                itemclick: function(view, record, item, index, e) {
                    // Игнорируем клики по чекбоксам (их обрабатывает checkchange)
                    if (e && e.target && e.target.type === 'checkbox') {
                        console.log('🔄 Клик по чекбоксу, пропускаем itemclick');
                        return;
                    }
                    
                    // Проверяем, что клик был по тексту или иконке, а не по чекбоксу
                    var target = e ? e.target : null;
                    if (target && target.className && target.className.indexOf && 
                        (target.className.indexOf('x-tree-node-checkbox') !== -1 ||
                         target.className.indexOf('x-tree-checkbox') !== -1)) {
                        console.log('🔄 Клик по области чекбокса, пропускаем itemclick');
                        return;
                    }
                    
                    console.log('🖱️ Клик по строке:', record.get('name'));
                    
                    // Если это группа (есть дочерние элементы) - переключаем все
                    if (record.hasChildNodes()) {
                        var isChecked = record.get('checked');
                        var newChecked = !isChecked;
                        
                        console.log('📂 Группа "' + record.get('name') + '", устанавливаем чекбокс в:', newChecked);
                        
                        // Проставляем чекбокс группе и всем дочерним элементам
                        record.set('checked', newChecked);
                        me.setCheckedForAllChildren(record, newChecked);
                        
                        // Обновляем список выбранных
                        me.updateSelected(vehicleStore, module);
                    }
                },
                // ИЗМЕНЕНИЕ ЧЕКБОКСА
                checkchange: function(node, checked) {
                    console.log('☑️ Изменение чекбокса:', node.get('name'), checked);
                    
                    if (node.hasChildNodes()) {
                        me.setCheckedForAllChildren(node, checked);
                    }
                    
                    me.updateSelected(vehicleStore, module);
                }
            }
        });

        vehicleStore.on('load', function() {
            console.log('🌳 Store загружен');
            me.updateAllVehicles(vehicleStore, module);
            setTimeout(function() {
                me.updateSelected(vehicleStore, module);
            }, 200);
        });

        me.items = [me.tree];
        me.callParent(arguments);
    },

    updateAllVehicles: function(store, module) {
        var result = [];
        var root = store.getRootNode();
        if (!root) {
            console.warn('⚠️ Корень дерева не найден');
            return;
        }
        
        function walk(node) {
            var children = node.childNodes || [];
            Ext.Array.forEach(children, function(child) {
                var agentId = child.get('agentid');
                var typeid = child.get('typeid');
                if (agentId && agentId > 0 && typeid !== 0) {
                    result.push({
                        id: agentId,
                        name: child.get('name') || 'Без имени',
                        bus_line: child.get('bus_line') || '',
                        record: child
                    });
                }
                if (child.hasChildNodes()) {
                    walk(child);
                }
            });
        }
        
        walk(root);
        module.allVehicles = result;
        console.log('✅ Найдено бортов в дереве:', module.allVehicles.length);
    },

    updateSelected: function(store, module) {
        var ids = [];
        var root = store.getRootNode();
        if (!root) return;
        
        function walk(node) {
            var children = node.childNodes || [];
            Ext.Array.forEach(children, function(child) {
                var agentId = child.get('agentid');
                var typeid = child.get('typeid');
                var checked = child.get('checked');
                
                if (agentId && agentId > 0 && typeid !== 0 && checked) {
                    ids.push(agentId);
                }
                if (child.hasChildNodes()) {
                    walk(child);
                }
            });
        }
        
        walk(root);
        
        module.selectedVehicles = ids;
        module.fireEvent('vehicleselected', ids);
        
        var tree = this.tree;
        if (tree) {
            if (ids.length > 0) {
                tree.setTitle('Выбрано: ' + ids.length + ' бортов');
            } else {
                tree.setTitle('Борты');
            }
        }
        
        console.log('📌 Выбрано бортов:', ids.length);
    },

    setCheckedForAllChildren: function(node, checked) {
        var children = node.childNodes || [];
        Ext.Array.forEach(children, function(child) {
            child.set('checked', checked);
            if (child.hasChildNodes()) {
                this.setCheckedForAllChildren(child, checked);
            }
        }, this);
    }
});

/**
 * Компонент главной панели
 */
Ext.define('Store.my_routes_extension.view.MainPanel', {
    extend: 'Ext.panel.Panel',
    layout: 'border',

    initComponent: function () {
        var me = this;
        var module = me.module;

        me.routeGridStore = Ext.create('Ext.data.Store', {
            fields: ['line_id', 'id', 'name', 'number', 'price', 'description'],
            data: []
        });

        me.grid = Ext.create('Ext.grid.Panel', {
            title: 'Все маршруты',
            store: me.routeGridStore,
            region: 'center',
            columns: [
                { text: 'ID', dataIndex: 'line_id', width: 60 },
                { text: 'Название маршрута', dataIndex: 'name', flex: 1 },
                { text: 'Номер', dataIndex: 'number', width: 100 },
                { text: 'Цена', dataIndex: 'price', width: 80, renderer: function(v) { return v ? v + ' ₽' : ''; } },
                { text: 'Описание', dataIndex: 'description', flex: 1 }
            ],
            bbar: Ext.create('Ext.toolbar.Toolbar', {
                items: [
                    { xtype: 'tbtext', text: 'Всего маршрутов: ' },
                    { xtype: 'tbtext', text: '0', id: 'route_count' },
                    '->',
                    {
                        xtype: 'button',
                        text: 'Назначить выбранным бортам',
                        iconCls: 'fa fa-check',
                        handler: me.onAssignRoute,
                        scope: me,
                        disabled: true,
                        id: 'assign_btn'
                    }
                ]
            }),
            listeners: {
                selectionchange: function (selModel, selected) {
                    var btn = this.down('#assign_btn');
                    var hasVehicles = module.selectedVehicles && module.selectedVehicles.length > 0;
                    
                    if (btn) {
                        btn.setDisabled(!(hasVehicles && selected.length > 0));
                    }
                },
                itemdblclick: function (grid, record) {
                    me.assignRoute(record);
                }
            }
        });

        me.selectedVehiclesStore = Ext.create('Ext.data.Store', {
            fields: ['id', 'name', 'bus_line', 'bus_line_desc', 'group'],
            data: []
        });

        me.vehiclesGrid = Ext.create('Ext.grid.Panel', {
            title: 'Выбранные борты',
            store: me.selectedVehiclesStore,
            region: 'south',
            height: 150,
            split: true,
            columns: [
                { text: 'ID', dataIndex: 'id', width: 80 },
                { text: 'Название', dataIndex: 'name', flex: 1 },
                { text: 'Текущий маршрут', dataIndex: 'bus_line', width: 150 },
                { text: 'Группа', dataIndex: 'group', width: 150 }
            ]
        });

        me.items = [me.grid, me.vehiclesGrid];
        me.callParent(arguments);

        module.on('routesloaded', me.onRoutesLoaded, me);
        module.on('vehicleselected', me.onVehiclesSelected, me);
    },

    onRoutesLoaded: function (routes) {
        var me = this;
        var records = [];
        Ext.Array.forEach(routes || [], function(route) {
            records.push({
                line_id: route.line_id,
                id: route.id,
                name: route.name || route.number || 'Без названия',
                number: route.number || '',
                price: route.price || '0.00',
                description: route.description || ''
            });
        });
        me.routeGridStore.loadData(records);
        me.updateRouteCount(records.length);
    },

    onVehiclesSelected: function (selectedIds) {
        var me = this;
        var module = me.module;
        var store = me.routeGridStore;
        
        console.log('📌 onVehiclesSelected вызван, ID:', selectedIds ? selectedIds.length : 0);
        
        // ⭐ ОБНОВЛЯЕМ КНОПКУ при изменении выбора бортов
        var btn = me.grid.down('#assign_btn');
        var selectedRoute = me.grid.getSelection();
        if (btn) {
            var hasVehicles = selectedIds && selectedIds.length > 0;
            btn.setDisabled(!(hasVehicles && selectedRoute && selectedRoute.length > 0));
        }
        
        if (selectedIds && selectedIds.length > 0) {
            var vehicles = module.allVehicles.filter(function(v) {
                return selectedIds.indexOf(v.id) !== -1;
            });
            
            console.log('🚗 Найдено бортов для отображения:', vehicles.length);
            
            me.selectedVehiclesStore.loadData(vehicles);
            me.vehiclesGrid.setTitle('Выбрано бортов: ' + vehicles.length);
            
            var selectedRouteIds = [];
            Ext.Array.forEach(vehicles, function(vehicle) {
                if (vehicle.bus_line && vehicle.bus_line.trim()) {
                    var route = module.routesData.find(function(r) {
                        return r.name === vehicle.bus_line || r.number === vehicle.bus_line;
                    });
                    if (route && selectedRouteIds.indexOf(route.line_id) === -1) {
                        selectedRouteIds.push(route.line_id);
                    }
                }
            });
            
            if (selectedRouteIds.length > 0) {
                store.filterBy(function(record) {
                    return selectedRouteIds.indexOf(record.get('line_id')) !== -1;
                });
                me.grid.setTitle('Маршруты для выбранных бортов (' + selectedRouteIds.length + ')');
            } else {
                store.clearFilter();
                me.grid.setTitle('Все маршруты');
            }
        } else {
            me.selectedVehiclesStore.loadData([]);
            me.vehiclesGrid.setTitle('Выбранные борты');
            store.clearFilter();
            me.grid.setTitle('Все маршруты');
        }
    },

    assignRoute: function (record) {
        var me = this;
        var module = me.module;
        var selected = me.selectedVehiclesStore.getCount();
        
        if (selected === 0) {
            Ext.Msg.alert('Внимание', 'Сначала выберите борта в левом дереве.');
            return;
        }

        var routeName = record.get('name') || record.get('number');
        var routeId = record.get('line_id') || record.get('id');
        module.assignRouteToVehicles(routeId, routeName);
    },

    onAssignRoute: function () {
        var me = this;
        var selected = me.grid.getSelection();
        if (selected.length === 0) {
            Ext.Msg.alert('Внимание', 'Выберите маршрут в таблице.');
            return;
        }
        me.assignRoute(selected[0]);
    },

    updateRouteCount: function (count) {
        var toolbar = this.grid.getDockedItems('toolbar[dock="bottom"]')[0];
        if (toolbar) {
            var textEl = toolbar.down('#route_count');
            if (textEl) {
                textEl.setText(count);
            }
        }
    }
});